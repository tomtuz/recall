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
    public string Code { get; set; } = "";
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public CourseVisibility Visibility { get; set; } = CourseVisibility.Private;
    public int OwnerId { get; set; }
    public AppUser Owner { get; set; } = null!;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public List<Topic> Topics { get; set; } = [];
}
