using Recall.Api.Cards;
using Recall.Api.Courses;

namespace Recall.Api.Topics;

public class Topic
{
    public int Id { get; set; }
    public int CourseId { get; set; }
    public Course Course { get; set; } = null!;
    public string Title { get; set; } = "";
    public int Position { get; set; }
    public string Summary { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public List<Card> Cards { get; set; } = [];
}
