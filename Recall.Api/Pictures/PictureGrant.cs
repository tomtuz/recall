using Recall.Api.Courses;

namespace Recall.Api.Pictures;

// Proof of an identical upload (user) or an authorized snapshot (course). No grants from typed card text.
public class PictureGrant
{
    public int Id { get; set; }
    public string MediaId { get; set; } = "";
    public int? UserId { get; set; }
    public int? CourseId { get; set; }
    public Course? Course { get; set; }
}
