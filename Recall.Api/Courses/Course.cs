using Recall.Api.Auth;
using Recall.Api.Topics;

namespace Recall.Api.Courses;

public enum CourseVisibility
{
    Private = 0,
    Public = 1,
}

public class Course
{
    public int Id { get; set; }

    /// <summary>Drawn by the server (see CourseCodes), unique, and never changed
    /// afterwards.</summary>
    public string Code { get; set; } = "";
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public CourseVisibility Visibility { get; set; } = CourseVisibility.Private;
    public int OwnerId { get; set; }
    public AppUser Owner { get; set; } = null!;

    /// <summary>The course this one was copied from ("Add to my courses"); null for
    /// originals.</summary>
    public int? CopiedFromId { get; set; }

    /// <summary>Painted subject icon id (the SPA's icon set); null = the toned pyramid.</summary>
    public string? Icon { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    /// <summary>When an administrator last changed this course, its topics or cards for its
    /// owner; null = never known.</summary>
    public DateTime? AdminChangedAt { get; set; }

    /// <summary>Made by hand to show what cards can do. Set by administrators, on public courses
    /// only; a copy never has it.</summary>
    public bool Promoted { get; set; }

    public List<Topic> Topics { get; set; } = [];
}
