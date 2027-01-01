namespace Recall.Api.Library;

public record LibraryMeDto(
    int Id,
    string Name,
    string Email,
    string Role,
    string? Icon,
    bool TwoFactor,
    bool ShareDiagnostics
);

public record LibraryUserDto(int Id, string Name, string? Icon, bool IsAdmin);

/// <summary>AdminChangedAt: when an administrator last changed somebody else's course. Only its owner and
/// administrators get it; for everybody else it is null.</summary>
public record LibraryCourseDto(
    int Id,
    string Code,
    string Title,
    string Description,
    string Visibility,
    int OwnerId,
    int? CopiedFromId,
    string? Icon,
    long UpdatedAt,
    long? AdminChangedAt,
    bool Promoted
);

public record LibraryTopicDto(int Id, int CourseId, string Title, string Summary, int Position);

/// <summary>Progress fields (state … nextIntervals) are null unless the caller owns the course;
/// nextIntervals holds the interval in days each rating would give now.</summary>
public record LibraryCardDto(
    int Id,
    int TopicId,
    string Question,
    string Answer,
    string Hint,
    int Difficulty,
    string Tags,
    string? State,
    int? DueInDays,
    int? IntervalDays,
    int? Reps,
    Dictionary<string, int>? NextIntervals
);

public record LibraryDto(
    LibraryMeDto? Me,
    List<LibraryUserDto> Users,
    List<LibraryCourseDto> Courses,
    List<LibraryTopicDto> Topics,
    List<LibraryCardDto> Cards,
    bool SignUpOpen
);
