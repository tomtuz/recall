using System.Security.Claims;
using Microsoft.EntityFrameworkCore;

namespace Recall.Api;

public static class CardsApi
{
    public static void MapCardsApi(this RouteGroupBuilder api)
    {
        api.MapGet(
                "/topics/{topicId:int}/cards",
                async (
                    RecallDbContext db,
                    ClaimsPrincipal user,
                    int topicId,
                    int? page,
                    int? pageSize,
                    string? state,
                    string? tag,
                    bool? due
                ) =>
                {
                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(t => t.Id == topicId);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", topicId);

                    var userId = user.UserId();
                    if (
                        topic.Course!.Visibility != CourseVisibility.Public
                        && userId != topic.Course.OwnerId
                        && !user.IsAdmin()
                    )
                        return ApiHelpers.NotFound("Topic", topicId);

                    var stateError = Validation.CheckCardState(state, out var parsedState);
                    if (stateError != null)
                        return ApiHelpers.ValidationError("state", stateError);

                    var (p, size, offset) = ApiHelpers.ParsePaging(page, pageSize);
                    var query = db.Cards.Include(c => c.Topic).Where(c => c.TopicId == topicId);

                    if (parsedState is { } stateFilter)
                        query = query.Where(c => c.State == stateFilter);
                    if (!string.IsNullOrWhiteSpace(tag))
                        query = query.Where(c => c.Tags.ToLower().Contains(tag.ToLower()));
                    if (due == true)
                        query = query.Where(c => c.DueAt != null && c.DueAt <= DateTime.UtcNow);
                    else if (due == false)
                        query = query.Where(c => c.DueAt == null || c.DueAt > DateTime.UtcNow);

                    query = query.OrderBy(c => c.Id);
                    var total = await query.CountAsync();
                    var items = await query.Skip(offset).Take(size).ToListAsync();

                    // Preserve active filters in pagination links so "next" never drops them.
                    var cardFilters = "";
                    if (state is not null)
                        cardFilters += $"&state={Uri.EscapeDataString(state)}";
                    if (!string.IsNullOrWhiteSpace(tag))
                        cardFilters += $"&tag={Uri.EscapeDataString(tag)}";
                    if (due is not null)
                        cardFilters += $"&due={due.Value.ToString().ToLowerInvariant()}";

                    var links = new Dictionary<string, Link>
                    {
                        ["self"] = Links.Self(
                            $"/api/v1/topics/{topicId}/cards?page={p}&pageSize={size}{cardFilters}"
                        ),
                        ["create"] = Links.Post($"/api/v1/topics/{topicId}/cards"),
                    };
                    if ((long)p * size < total)
                        links["next"] = Links.Self(
                            $"/api/v1/topics/{topicId}/cards?page={p + 1}&pageSize={size}{cardFilters}"
                        );
                    if (p > 1)
                        links["prev"] = Links.Self(
                            $"/api/v1/topics/{topicId}/cards?page={p - 1}&pageSize={size}{cardFilters}"
                        );

                    return Results.Ok(
                        new ListResponse<CardDto>(
                            items.Select(Mappers.ToDto).ToList(),
                            links,
                            ApiHelpers.BuildMeta(p, size, total)
                        )
                    );
                }
            )
            .Produces<ListResponse<CardDto>>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapPost(
                "/topics/{topicId:int}/cards",
                async (
                    RecallDbContext db,
                    ClaimsPrincipal user,
                    int topicId,
                    CardCreateRequest req
                ) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(t => t.Id == topicId);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", topicId);
                    if (topic.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(topic.Course, "Topic", topicId);

                    var error =
                        Validation.CheckTitle(req.Question, 500, "Question")
                        ?? Validation.CheckTitle(req.Answer, 1000, "Answer")
                        ?? Validation.CheckDifficulty(req.Difficulty)
                        ?? Validation.CheckOptionalText(req.Hint, 500, "Hint")
                        ?? Validation.CheckOptionalText(req.Tags, 200, "Tags");
                    if (error != null)
                        return ApiHelpers.ValidationError("Body", error);

                    var card = new Card
                    {
                        TopicId = topicId,
                        Question = req.Question.Trim(),
                        Answer = req.Answer.Trim(),
                        Hint = req.Hint?.Trim(),
                        Difficulty = req.Difficulty ?? 3,
                        Tags = req.Tags?.Trim() ?? "",
                        Topic = topic,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow,
                    };
                    db.Cards.Add(card);
                    await db.SaveChangesAsync();

                    return Results.Created($"/api/v1/cards/{card.Id}", card.ToDto());
                }
            )
            .Produces<CardDto>(StatusCodes.Status201Created)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        api.MapGet(
                "/cards/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var card = await db
                        .Cards.Include(c => c.Topic)
                            .ThenInclude(t => t!.Course)
                                .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (card is null)
                        return ApiHelpers.NotFound("Card", id);

                    var course = card.Topic!.Course!;
                    var userId = user.UserId();
                    if (
                        course.Visibility != CourseVisibility.Public
                        && userId != course.OwnerId
                        && !user.IsAdmin()
                    )
                        return ApiHelpers.NotFound("Card", id);

                    return Results.Ok(card.ToDto());
                }
            )
            .Produces<CardDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        api.MapPatch(
                "/cards/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id, CardUpdateRequest req) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var card = await db
                        .Cards.Include(c => c.Topic)
                            .ThenInclude(t => t!.Course)
                                .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (card is null)
                        return ApiHelpers.NotFound("Card", id);
                    if (card.Topic!.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(card.Topic.Course, "Card", id);

                    var diffError = Validation.CheckDifficulty(req.Difficulty);
                    if (diffError != null)
                        return ApiHelpers.ValidationError("Difficulty", diffError);
                    var patchError =
                        Validation.CheckOptionalTitle(req.Question, 500, "Question")
                        ?? Validation.CheckOptionalTitle(req.Answer, 1000, "Answer")
                        ?? Validation.CheckOptionalText(req.Hint, 500, "Hint")
                        ?? Validation.CheckOptionalText(req.Tags, 200, "Tags");
                    if (patchError != null)
                        return ApiHelpers.ValidationError("Body", patchError);

                    if (req.Question is not null)
                        card.Question = req.Question.Trim();
                    if (req.Answer is not null)
                        card.Answer = req.Answer.Trim();
                    if (req.Hint is not null)
                        card.Hint = req.Hint.Trim() == "" ? null : req.Hint.Trim();
                    if (req.Tags is not null)
                        card.Tags = req.Tags.Trim();
                    if (req.Difficulty is not null)
                        card.Difficulty = req.Difficulty.Value;
                    card.UpdatedAt = DateTime.UtcNow;

                    await db.SaveChangesAsync();
                    return Results.Ok(card.ToDto());
                }
            )
            .Produces<CardDto>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        api.MapDelete(
                "/cards/{id:int}",
                async (RecallDbContext db, ClaimsPrincipal user, int id) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var card = await db
                        .Cards.Include(c => c.Topic)
                            .ThenInclude(t => t!.Course)
                                .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(c => c.Id == id);
                    if (card is null)
                        return ApiHelpers.NotFound("Card", id);
                    if (card.Topic!.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(card.Topic.Course, "Card", id);

                    db.Cards.Remove(card);
                    await db.SaveChangesAsync();
                    return Results.NoContent();
                }
            )
            .Produces(StatusCodes.Status204NoContent)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);

        // ---- Hierarchical endpoint (spans all 3 objects) ----

        api.MapGet(
                "/courses/{courseId:int}/topics/{topicId:int}/cards",
                async (
                    RecallDbContext db,
                    ClaimsPrincipal user,
                    int courseId,
                    int topicId,
                    int? page,
                    int? pageSize
                ) =>
                {
                    // Scope the course first so private courses are indistinguishable from missing ones.
                    var course = await ApiHelpers
                        .ScopeCourses(db, user)
                        .FirstOrDefaultAsync(c => c.Id == courseId);
                    if (course is null)
                        return ApiHelpers.NotFound("Course", courseId);

                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(t => t.Id == topicId && t.CourseId == courseId);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", topicId);

                    var (p, size, offset) = ApiHelpers.ParsePaging(page, pageSize);
                    var query = db
                        .Cards.Include(c => c.Topic)
                        .Where(c => c.TopicId == topicId)
                        .OrderBy(c => c.Id);
                    var total = await query.CountAsync();
                    var items = await query.Skip(offset).Take(size).ToListAsync();

                    var hierarchicalPath = $"/api/v1/courses/{courseId}/topics/{topicId}/cards";
                    var links = new Dictionary<string, Link>
                    {
                        ["self"] = Links.Self($"{hierarchicalPath}?page={p}&pageSize={size}"),
                        ["first"] = Links.Self($"{hierarchicalPath}?page=1&pageSize={size}"),
                    };
                    if ((long)p * size < total)
                        links["next"] = Links.Self(
                            $"{hierarchicalPath}?page={p + 1}&pageSize={size}"
                        );
                    if (p > 1)
                        links["prev"] = Links.Self(
                            $"{hierarchicalPath}?page={p - 1}&pageSize={size}"
                        );

                    return Results.Ok(
                        new ListResponse<CardDto>(
                            items.Select(Mappers.ToDto).ToList(),
                            links,
                            ApiHelpers.BuildMeta(p, size, total)
                        )
                    );
                }
            )
            .Produces<ListResponse<CardDto>>(StatusCodes.Status200OK)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound);

        // ---- Bulk import (cards) ----

        api.MapPost(
                "/topics/{id:int}/cards/import",
                async (RecallDbContext db, ClaimsPrincipal user, int id, CardImportRequest req) =>
                {
                    var userId = user.UserId();
                    if (userId is null)
                        return ApiHelpers.Unauthorized();

                    var topic = await db
                        .Topics.Include(t => t.Course)
                            .ThenInclude(c => c!.Owner)
                        .FirstOrDefaultAsync(t => t.Id == id);
                    if (topic is null)
                        return ApiHelpers.NotFound("Topic", id);
                    if (topic.Course!.OwnerId != userId && !user.IsAdmin())
                        return ApiHelpers.Deny(topic.Course, "Topic", id);

                    if (req.Cards is null || req.Cards.Count == 0)
                        return ApiHelpers.ValidationError(
                            "Cards",
                            "At least one card is required."
                        );
                    if (req.Cards.Count > Validation.MaxImportCards)
                        return ApiHelpers.ValidationError(
                            "Cards",
                            $"At most {Validation.MaxImportCards} cards can be imported at once."
                        );

                    var errors = new List<ErrorDetail>();
                    var valid = new List<Card>();
                    for (var i = 0; i < req.Cards.Count; i++)
                    {
                        var row = req.Cards[i];
                        if (row is null)
                        {
                            errors.Add(
                                new ErrorDetail(
                                    "ROW_INVALID",
                                    $"Row {i + 1}: card object is required."
                                )
                            );
                            continue;
                        }
                        var questionError = Validation.CheckTitle(row.Question, 500, "Question");
                        var answerError = Validation.CheckTitle(row.Answer, 1000, "Answer");
                        var difficultyError = Validation.CheckDifficulty(row.Difficulty);
                        var firstRowError =
                            questionError
                            ?? answerError
                            ?? difficultyError
                            ?? Validation.CheckOptionalText(row.Hint, 500, "Hint")
                            ?? Validation.CheckOptionalText(row.Tags, 200, "Tags");
                        if (firstRowError != null)
                        {
                            errors.Add(
                                new ErrorDetail("ROW_INVALID", $"Row {i + 1}: {firstRowError}")
                            );
                            continue;
                        }
                        valid.Add(
                            new Card
                            {
                                TopicId = id,
                                Question = row.Question.Trim(),
                                Answer = row.Answer.Trim(),
                                Hint = row.Hint?.Trim(),
                                Difficulty = row.Difficulty ?? 3,
                                Tags = row.Tags?.Trim() ?? "",
                                Topic = topic,
                                CreatedAt = DateTime.UtcNow,
                                UpdatedAt = DateTime.UtcNow,
                            }
                        );
                    }

                    if (errors.Count > 0)
                        return Results.Json(
                            new ErrorResponse(errors),
                            statusCode: StatusCodes.Status400BadRequest
                        );

                    db.Cards.AddRange(valid);
                    await db.SaveChangesAsync();

                    return Results.Created(
                        $"/api/v1/topics/{id}/cards",
                        new CardImportDto(valid.Count, valid.Select(Mappers.ToDto).ToList())
                    );
                }
            )
            .Produces<CardImportDto>(StatusCodes.Status201Created)
            .Produces<ErrorResponse>(StatusCodes.Status400BadRequest)
            .Produces<ErrorResponse>(StatusCodes.Status401Unauthorized)
            .Produces<ErrorResponse>(StatusCodes.Status403Forbidden)
            .Produces<ErrorResponse>(StatusCodes.Status404NotFound)
            .Produces<ErrorResponse>(StatusCodes.Status409Conflict);
    }
}

public record CardCreateRequest(
    string Question,
    string Answer,
    string? Hint,
    int? Difficulty,
    string? Tags
);

public record CardUpdateRequest(
    string? Question,
    string? Answer,
    string? Hint,
    int? Difficulty,
    string? Tags
);

public record CardImportItem(
    string Question,
    string Answer,
    string? Hint,
    int? Difficulty,
    string? Tags
);

public record CardImportRequest(List<CardImportItem> Cards);

public record CardDto(
    int Id,
    int TopicId,
    string TopicTitle,
    string Question,
    string Answer,
    string? Hint,
    int Difficulty,
    string Tags,
    string State,
    double Ease,
    int IntervalDays,
    int Reps,
    int Lapses,
    DateTime? DueAt,
    DateTime? LastReviewedAt,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public record CardImportDto(int Imported, List<CardDto> Cards);

public static partial class Mappers
{
    public static CardDto ToDto(this Card c) =>
        new(
            c.Id,
            c.TopicId,
            c.Topic.Title,
            c.Question,
            c.Answer,
            c.Hint,
            c.Difficulty,
            c.Tags,
            c.State.ToString(),
            c.Ease,
            c.IntervalDays,
            c.Reps,
            c.Lapses,
            c.DueAt,
            c.LastReviewedAt,
            c.CreatedAt,
            c.UpdatedAt
        );
}
