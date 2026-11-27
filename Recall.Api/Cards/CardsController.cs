using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Data;
using Recall.Api.Topics;

namespace Recall.Api.Cards;

public class CardsController(RecallDbContext db) : ApiControllerBase
{
    [HttpGet("topics/{topicId:int}/cards")]
    [ProducesResponseType<ListResponse<CardDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> List(
        int topicId,
        int? page,
        int? pageSize,
        string? state,
        string? tag,
        bool? due
    )
    {
        var topic = await FindTopicAsync(topicId);
        if (topic is null || !topic.Course.IsVisibleTo(User))
            return NotFoundError("Topic", topicId);

        var stateError = Validation.CheckCardState(state, out var parsedState);
        if (stateError != null)
            return ValidationError("state", stateError);

        var query = db.Cards.Include(c => c.Topic).Where(c => c.TopicId == topicId);
        if (parsedState is { } stateFilter)
            query = query.Where(c => c.State == stateFilter);
        if (!string.IsNullOrWhiteSpace(tag))
            query = query.Where(c => c.Tags.ToLower().Contains(tag.ToLower()));
        if (due == true)
            query = query.Where(c => c.DueAt != null && c.DueAt <= DateTime.UtcNow);
        else if (due == false)
            query = query.Where(c => c.DueAt == null || c.DueAt > DateTime.UtcNow);

        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);

        var paging = PageRequest.From(page, pageSize);
        query = query.OrderBy(c => c.Id);
        var total = await query.CountAsync();
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync();

        // Keep the active filters in the paging links so "next" never drops them.
        var filters = "";
        if (state is not null)
            filters += $"&state={Uri.EscapeDataString(state)}";
        if (!string.IsNullOrWhiteSpace(tag))
            filters += $"&tag={Uri.EscapeDataString(tag)}";
        if (due is not null)
            filters += $"&due={due.Value.ToString().ToLowerInvariant()}";

        return Ok(
            paging.ToResponse(
                [.. items.Select(c => c.ToDto())],
                total,
                $"/api/v1/topics/{topicId}/cards",
                filters,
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
    public async Task<IActionResult> Create(int topicId, CardCreateRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(topicId);
        if (topic is null)
            return NotFoundError("Topic", topicId);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", topicId);

        var error = CheckNewCard(req.Question, req.Answer, req.Hint, req.Difficulty, req.Tags);
        if (error != null)
            return ValidationError("Body", error);

        var card = NewCard(topic, req.Question, req.Answer, req.Hint, req.Difficulty, req.Tags);
        db.Cards.Add(card);
        await db.SaveChangesAsync();

        return Created($"/api/v1/cards/{card.Id}", card.ToDto());
    }

    [HttpGet("cards/{id:int}")]
    [ProducesResponseType<CardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(int id)
    {
        var card = await FindCardAsync(id);
        if (card is null || !card.Topic.Course.IsVisibleTo(User))
            return NotFoundError("Card", id);
        return Ok(card.ToDto());
    }

    [HttpPatch("cards/{id:int}")]
    [ProducesResponseType<CardDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(int id, CardUpdateRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var card = await FindCardAsync(id);
        if (card is null)
            return NotFoundError("Card", id);
        if (!card.Topic.Course.IsEditableBy(User))
            return Deny(card.Topic.Course, "Card", id);

        var difficultyError = Validation.CheckDifficulty(req.Difficulty);
        if (difficultyError != null)
            return ValidationError("Difficulty", difficultyError);
        var error =
            Validation.CheckOptionalTitle(req.Question, 500, "Question")
            ?? Validation.CheckOptionalTitle(req.Answer, 1000, "Answer")
            ?? Validation.CheckOptionalText(req.Hint, 500, "Hint")
            ?? Validation.CheckOptionalText(req.Tags, 200, "Tags");
        if (error != null)
            return ValidationError("Body", error);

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
        return Ok(card.ToDto());
    }

    [HttpDelete("cards/{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(int id)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var card = await FindCardAsync(id);
        if (card is null)
            return NotFoundError("Card", id);
        if (!card.Topic.Course.IsEditableBy(User))
            return Deny(card.Topic.Course, "Card", id);

        db.Cards.Remove(card);
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>The hierarchical read: cards of one topic, addressed through its course.</summary>
    [HttpGet("courses/{courseId:int}/topics/{topicId:int}/cards")]
    [ProducesResponseType<ListResponse<CardDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ListInCourse(
        int courseId,
        int topicId,
        int? page,
        int? pageSize
    )
    {
        // Scope the course first so private courses are indistinguishable from missing ones.
        if (!await db.Courses.VisibleTo(User).AnyAsync(c => c.Id == courseId))
            return NotFoundError("Course", courseId);
        if (!await db.Topics.AnyAsync(t => t.Id == topicId && t.CourseId == courseId))
            return NotFoundError("Topic", topicId);

        if (PageRequest.Validate(page, pageSize) is { } badPage)
            return ValidationError(badPage.Field, badPage.Message);

        var paging = PageRequest.From(page, pageSize);
        var query = db
            .Cards.Include(c => c.Topic)
            .Where(c => c.TopicId == topicId)
            .OrderBy(c => c.Id);
        var total = await query.CountAsync();
        var items = await query.Skip(paging.Offset).Take(paging.Size).ToListAsync();

        return Ok(
            paging.ToResponse(
                [.. items.Select(c => c.ToDto())],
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
    public async Task<IActionResult> GetInCourse(int courseId, int topicId, int id)
    {
        if (!await db.Courses.VisibleTo(User).AnyAsync(c => c.Id == courseId))
            return NotFoundError("Course", courseId);
        if (!await db.Topics.AnyAsync(t => t.Id == topicId && t.CourseId == courseId))
            return NotFoundError("Topic", topicId);
        var card = await FindCardAsync(id);
        if (card is null || card.TopicId != topicId)
            return NotFoundError("Card", id);
        return Ok(card.ToDto());
    }

    [HttpPost("topics/{id:int}/cards/import")]
    [ProducesResponseType<CardImportDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Import(int id, CardImportRequest req)
    {
        if (CurrentUserId is null)
            return UnauthorizedError();

        var topic = await FindTopicAsync(id);
        if (topic is null)
            return NotFoundError("Topic", id);
        if (!topic.Course.IsEditableBy(User))
            return Deny(topic.Course, "Topic", id);

        if (req.Cards is null || req.Cards.Count == 0)
            return ValidationError("Cards", "At least one card is required.");
        if (req.Cards.Count > Validation.MaxImportCards)
            return ValidationError(
                "Cards",
                $"At most {Validation.MaxImportCards} cards can be imported at once."
            );

        // Validate every row first: one bad row rejects the whole import, listing each error.
        var errors = new List<ErrorDetail>();
        var cards = new List<Card>();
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
                errors.Add(new ErrorDetail("ROW_INVALID", $"Row {i + 1}: {rowError}"));
            else
                cards.Add(
                    NewCard(topic, row.Question, row.Answer, row.Hint, row.Difficulty, row.Tags)
                );
        }
        if (errors.Count > 0)
            return BadRequest(new ErrorResponse(errors));

        db.Cards.AddRange(cards);
        await db.SaveChangesAsync();

        return Created(
            $"/api/v1/topics/{id}/cards",
            new CardImportDto(cards.Count, [.. cards.Select(c => c.ToDto())])
        );
    }

    private Task<Topic?> FindTopicAsync(int id) =>
        db.Topics.Include(t => t.Course).FirstOrDefaultAsync(t => t.Id == id);

    private Task<Card?> FindCardAsync(int id) =>
        db
            .Cards.Include(c => c.Topic)
                .ThenInclude(t => t.Course)
            .FirstOrDefaultAsync(c => c.Id == id);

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
            Hint = hint?.Trim(),
            Difficulty = difficulty ?? 3,
            Tags = tags?.Trim() ?? "",
            CreatedAt = now,
            UpdatedAt = now,
        };
    }
}
