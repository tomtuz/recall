using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Pictures;
using Recall.Api.Topics;

namespace Recall.Api.Cards;

/// <summary>Cards of a topic: list, read, change, import, and the hierarchical list through the
/// course.</summary>
public class CardsController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("topics/{topicId:int}/cards")]
    [AccountBudget("Search", 120, "tag")]
    [ProducesResponseType<ListResponse<CardDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> List(
        int topicId,
        int? page,
        int? pageSize,
        string? state,
        string? tag,
        bool? due,
        CancellationToken ct
    )
    {
        var topic = await FindTopicAsync(topicId, ct);
        if (topic is null || !topic.Course.IsVisibleTo(User))
            return NotFoundError("Topic", topicId);

        if (Validation.CheckCardState(state, out var parsedState) is { } badState)
            return ValidationError("state", badState);
        // State and due date are the owner's progress; filtering by them would reveal it.
        var owner = User.OwnsCourse(topic.Course);
        if (!owner && state is not null)
            return ValidationError("state", "Review-state filters apply only to your own courses.");
        if (!owner && due is not null)
            return ValidationError("due", "Due-date filters apply only to your own courses.");
        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);
        var paging = PageRequest.From(page, pageSize);
        var query = db.Cards.Include(c => c.Topic).Where(c => c.TopicId == topicId);

        if (parsedState is { } wanted)
            query = query.Where(c => c.State == wanted);
        if (!string.IsNullOrWhiteSpace(tag))
            query = query.Where(c => c.Tags.ToLower().Contains(tag.ToLower()));
        if (due == true)
            query = query.Where(c => c.DueAt != null && c.DueAt <= DateTime.UtcNow);
        else if (due == false)
            query = query.Where(c => c.DueAt == null || c.DueAt > DateTime.UtcNow);

        query = query.OrderBy(c => c.Id);
        var total = await query.CountAsync(ct);
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync(ct);

        // Preserve active filters in pagination links so "next" never drops them.
        var cardFilters = "";
        if (state is not null)
            cardFilters += $"&state={Uri.EscapeDataString(state)}";
        if (!string.IsNullOrWhiteSpace(tag))
            cardFilters += $"&tag={Uri.EscapeDataString(tag)}";
        if (due is not null)
            cardFilters += $"&due={due.Value.ToString().ToLowerInvariant()}";

        return Ok(
            paging.ToResponse(
                [.. items.Select(c => c.ToDto(owner))],
                total,
                $"/api/v1/topics/{topicId}/cards",
                cardFilters,
                createHref: $"/api/v1/topics/{topicId}/cards"
            )
        );
    }

    [HttpPost("topics/{topicId:int}/cards")]
    [ProducesResponseType<CardDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(
        int topicId,
        CardCreateRequest req,
        CancellationToken ct
    )
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(topicId, ct);
        if (topic is null)
            return NotFoundError("Topic", topicId);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", topicId);

        var error = CheckNewCard(req.Question, req.Answer, req.Hint, req.Difficulty, req.Tags);
        if (error != null)
            return ValidationError("Body", error);

        var card = NewCard(topic, req.Question, req.Answer, req.Hint, req.Difficulty, req.Tags);
        db.Cards.Add(card);
        var quota = new PictureQuota(
            db,
            topic.Course.OwnerId,
            HttpContext.RequestServices.GetRequiredService<IConfiguration>()
        );
        await using var pictures = await quota.BeginAsync(ct);
        await PictureAccess.AttachAsync(
            db,
            userId.Value,
            topic.Course,
            [card.Question, card.Answer, card.Hint],
            ct
        );
        db.MarkAdminChange(User, topic.Course);
        await db.SaveChangesAsync(ct);

        if (!await quota.AcceptAsync(pictures, ct))
            return PictureQuota.Full();
        return Created($"/api/v1/cards/{card.Id}", card.ToDto(User.OwnsCourse(topic.Course)));
    }

    [HttpGet("cards/{id:int}")]
    [ProducesResponseType<CardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var card = await FindCardAsync(id, ct);
        if (card is null || !card.Topic.Course.IsVisibleTo(User))
            return NotFoundError("Card", id);
        return Ok(card.ToDto(User.OwnsCourse(card.Topic.Course)));
    }

    [HttpPatch("cards/{id:int}")]
    [ProducesResponseType<CardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, CardUpdateRequest req, CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        // A move and a review lock the same card. Check the source only after the previous writer commits.
        await using var move = req.TopicId is null
            ? null
            : await db.Database.BeginTransactionAsync(ct);
        if (move != null)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM \"Cards\" WHERE \"Id\" = {id} FOR UPDATE",
                ct
            );
        var card = await FindCardAsync(id, ct);
        if (card is null)
            return NotFoundError("Card", id);
        var course = card.Topic.Course;
        if (!course.IsEditableBy(User))
            return Deny(course, "Card", id);

        var diffError = Validation.CheckDifficulty(req.Difficulty);
        if (diffError != null)
            return ValidationError("Difficulty", diffError);
        var patchError =
            Validation.CheckOptionalTitle(req.Question, 500, "Question")
            ?? Validation.CheckOptionalTitle(req.Answer, 1000, "Answer")
            ?? Validation.CheckOptionalText(req.Hint, 500, "Hint")
            ?? Validation.CheckOptionalText(req.Tags, 200, "Tags");
        if (patchError != null)
            return ValidationError("Body", patchError);

        if (
            req.TopicId.HasValue != req.FromTopicId.HasValue
            || req.TopicId is <= 0
            || req.FromTopicId is <= 0
        )
            return ValidationError(
                "TopicId",
                "A move needs the current and destination topic IDs."
            );
        if (req.TopicId is int target)
        {
            if (card.TopicId != req.FromTopicId)
                return ConflictError(
                    "This card has already moved. Open it again in its new topic."
                );
            var topic = await db.Topics.SingleOrDefaultAsync(
                t => t.CourseId == course.Id && t.Id == target,
                ct
            );
            if (topic is null)
                return NotFoundError("Topic", target);
            card.Topic = topic;
        }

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
        db.ChangeTracker.DetectChanges();
        if (db.Entry(card).State == EntityState.Modified)
            card.UpdatedAt = DateTime.UtcNow;

        var quota = new PictureQuota(
            db,
            course.OwnerId,
            HttpContext.RequestServices.GetRequiredService<IConfiguration>()
        );
        await using var pictures = await quota.BeginAsync(ct);
        await PictureAccess.AttachAsync(
            db,
            userId.Value,
            course,
            [req.Question, req.Answer, req.Hint],
            ct
        );
        db.MarkAdminChange(User, course);
        await db.SaveChangesAsync(ct);
        if (!await quota.AcceptAsync(pictures ?? move, ct))
            return PictureQuota.Full();
        return Ok(card.ToDto(User.OwnsCourse(course)));
    }

    [HttpDelete("cards/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var card = await FindCardAsync(id, ct);
        if (card is null)
            return NotFoundError("Card", id);
        if (!card.Topic.Course.IsEditableBy(User))
            return Deny(card.Topic.Course, "Card", id);

        db.Cards.Remove(card);
        db.MarkAdminChange(User, card.Topic.Course);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("courses/{courseId:int}/topics/{topicId:int}/cards")]
    [ProducesResponseType<ListResponse<CardDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ListInCourse(
        int courseId,
        int topicId,
        int? page,
        int? pageSize,
        CancellationToken ct
    )
    {
        // Scope the course first so private courses are indistinguishable from missing ones.
        var course = await db
            .Courses.VisibleTo(User)
            .FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null)
            return NotFoundError("Course", courseId);

        if (!await db.Topics.AnyAsync(t => t.Id == topicId && t.CourseId == courseId, ct))
            return NotFoundError("Topic", topicId);

        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);
        var paging = PageRequest.From(page, pageSize);
        var query = db
            .Cards.Include(c => c.Topic)
            .Where(c => c.TopicId == topicId)
            .OrderBy(c => c.Id);
        var total = await query.CountAsync(ct);
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync(ct);

        var owner = User.OwnsCourse(course);
        return Ok(
            paging.ToResponse(
                [.. items.Select(c => c.ToDto(owner))],
                total,
                $"/api/v1/courses/{courseId}/topics/{topicId}/cards",
                withFirst: true
            )
        );
    }

    /// <summary>One card addressed through its course and topic: GET /courses/1/topics/18/cards/7.</summary>
    [HttpGet("courses/{courseId:int}/topics/{topicId:int}/cards/{id:int}")]
    [ProducesResponseType<CardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetInCourse(
        int courseId,
        int topicId,
        int id,
        CancellationToken ct
    )
    {
        if (!await db.Courses.VisibleTo(User).AnyAsync(c => c.Id == courseId, ct))
            return NotFoundError("Course", courseId);
        if (!await db.Topics.AnyAsync(t => t.Id == topicId && t.CourseId == courseId, ct))
            return NotFoundError("Topic", topicId);
        var card = await FindCardAsync(id, ct);
        if (card is null || card.TopicId != topicId)
            return NotFoundError("Card", id);
        return Ok(card.ToDto(User.OwnsCourse(card.Topic.Course)));
    }

    [HttpPost("topics/{id:int}/cards/import")]
    [AccountBudget("Import", 90)]
    [ProducesResponseType<CardImportDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Import(int id, CardImportRequest req, CancellationToken ct)
    {
        var userId = CurrentUserId;
        if (userId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(id, ct);
        if (topic is null)
            return NotFoundError("Topic", id);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", id);

        if (req.Cards is null || req.Cards.Count == 0)
            return ValidationError("Cards", "At least one card is required.");
        if (req.Cards.Count > Validation.MaxImportCards)
            return ValidationError(
                "Cards",
                $"At most {Validation.MaxImportCards} cards per import."
            );

        var errors = new List<ErrorDetail>();
        var valid = new List<Card>();
        for (var i = 0; i < req.Cards.Count; i++)
        {
            var row = req.Cards[i];
            if (row is null)
            {
                errors.Add(
                    new ErrorDetail("ROW_INVALID", $"Row {i + 1}: card object is required.")
                );
                continue;
            }
            var rowError = CheckNewCard(
                row.Question,
                row.Answer,
                row.Hint,
                row.Difficulty,
                row.Tags
            );
            if (rowError != null)
            {
                errors.Add(new ErrorDetail("ROW_INVALID", $"Row {i + 1}: {rowError}"));
                continue;
            }
            valid.Add(NewCard(topic, row.Question, row.Answer, row.Hint, row.Difficulty, row.Tags));
        }

        if (errors.Count > 0)
            return BadRequest(new ErrorResponse(errors));

        db.Cards.AddRange(valid);
        var quota = new PictureQuota(
            db,
            topic.Course.OwnerId,
            HttpContext.RequestServices.GetRequiredService<IConfiguration>()
        );
        await using var pictures = await quota.BeginAsync(ct);
        await PictureAccess.AttachAsync(
            db,
            userId.Value,
            topic.Course,
            valid.SelectMany(c => new[] { c.Question, c.Answer, c.Hint }),
            ct
        );
        db.MarkAdminChange(User, topic.Course);
        await db.SaveChangesAsync(ct);

        if (!await quota.AcceptAsync(pictures, ct))
            return PictureQuota.Full();
        return Created(
            $"/api/v1/topics/{id}/cards",
            new CardImportDto(
                valid.Count,
                valid.Select(c => c.ToDto(User.OwnsCourse(topic.Course))).ToList()
            )
        );
    }

    private Task<Topic?> FindTopicAsync(int id, CancellationToken ct) =>
        db.Topics.Include(t => t.Course).FirstOrDefaultAsync(t => t.Id == id, ct);

    private Task<Card?> FindCardAsync(int id, CancellationToken ct) =>
        db
            .Cards.Include(c => c.Topic)
                .ThenInclude(t => t.Course)
            .FirstOrDefaultAsync(c => c.Id == id, ct);

    private static string? CheckNewCard(
        string? question,
        string? answer,
        string? hint,
        int? difficulty,
        string? tags
    ) =>
        Validation.CheckTitle(question, 500, "Question")
        ?? Validation.CheckTitle(answer, 1000, "Answer")
        ?? Validation.CheckDifficulty(difficulty)
        ?? Validation.CheckOptionalText(hint, 500, "Hint")
        ?? Validation.CheckOptionalText(tags, 200, "Tags");

    private static Card NewCard(
        Topic topic,
        string question,
        string answer,
        string? hint,
        int? difficulty,
        string? tags
    )
    {
        var now = DateTime.UtcNow;
        return new Card
        {
            TopicId = topic.Id,
            Topic = topic,
            Question = question.Trim(),
            Answer = answer.Trim(),
            Hint = string.IsNullOrWhiteSpace(hint) ? null : hint.Trim(),
            Difficulty = difficulty ?? 3,
            Tags = tags?.Trim() ?? "",
            CreatedAt = now,
            UpdatedAt = now,
        };
    }
}
