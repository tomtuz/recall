using System.Text.Json;
using Microsoft.OpenApi.Any;
using Recall.Api.Account;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Common;
using Recall.Api.Courses;
using Recall.Api.Library;
using Recall.Api.Pictures;
using Recall.Api.Recovery;
using Recall.Api.Study;
using Recall.Api.Topics;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace Recall.Api.Swagger;

/// <summary>Fictional success bodies, built from the real response records so they always match the
/// schemas.</summary>
public static class SwaggerResponseExamples
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly DateTime Created = new(2026, 9, 22, 12, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime Due = Created.AddDays(3);

    private static readonly CourseDto Course = new(
        1,
        "K7M2QX9P",
        "Web application design",
        "REST APIs and browser clients",
        "Public",
        1,
        "Example Learner",
        Created,
        Created,
        null,
        "globe",
        false,
        CourseMappings.CourseLinks(1)
    );
    private static readonly TopicDto Topic = new(
        1,
        1,
        Course.Title,
        "HTTP basics",
        1,
        "Methods and status codes",
        Created,
        Created,
        TopicMappings.TopicLinks(1, 1)
    );
    private static readonly CardDto Card = new(
        1,
        1,
        Topic.Title,
        "Which status indicates a created resource?",
        "201 Created",
        "A successful POST",
        2,
        "http,rest",
        "Review",
        2.5,
        3,
        2,
        0,
        Due,
        Created,
        Created,
        Created,
        CardMappings.CardLinks(1, 1)
    );

    // What the request examples of these operations lead to (SwaggerExamples.For).
    private static readonly CourseDto CourseCopy = Course with
    {
        Id = 2,
        Code = "R4T8WZ3C",
        Visibility = "Private",
        OwnerId = 2,
        OwnerName = "Second Learner",
        CopiedFromId = Course.Id,
        Links = CourseMappings.CourseLinks(2),
    };
    private static readonly CardDto NewCard = Card with
    {
        State = "New",
        IntervalDays = 0,
        Reps = 0,
        DueAt = null,
        LastReviewedAt = null,
    };
    private static readonly CardDto ImportedCard = NewCard with
    {
        Question = "What does HTTP stand for?",
        Answer = "Hypertext Transfer Protocol",
        Hint = "A web protocol",
        Difficulty = 1,
        Tags = "http",
    };
    private static readonly Dictionary<string, int> States = new()
    {
        ["New"] = 4,
        ["Learning"] = 2,
        ["Review"] = 6,
        ["Relearning"] = 0,
    };

    public static IOpenApiAny Json(object value) =>
        OpenApiAnyFactory.CreateFromJson(JsonSerializer.Serialize(value, JsonOptions));

    public static object? For(Type? type, string key) =>
        key switch
        {
            "PATCH courses/{id}" => Course with
            {
                Description = "Updated course description",
                Visibility = "Private",
                UpdatedAt = Created.AddHours(1),
            },
            "POST courses/{id}/copy" => CourseCopy,
            "PATCH topics/{id}" => Topic with
            {
                Summary = "Requests and responses",
                Position = 2,
                UpdatedAt = Created.AddHours(1),
            },
            "PATCH cards/{id}" => Card with
            {
                TopicId = 2,
                TopicTitle = "HTTP responses",
                Question = "Which HTTP status means Created?",
                Answer = "201",
                UpdatedAt = Created.AddHours(1),
            },
            "POST topics/{topicId}/cards" => NewCard,
            "POST topics/{id}/cards/import" => new CardImportDto(1, [ImportedCard]),
            _ => For(type),
        };

    private static object? For(Type? type) =>
        type switch
        {
            _ when type == typeof(IssuedLink) => new IssuedLink { Token = new string('0', 64) },
            _ when type == typeof(ListResponse<AccessMember>) => PasswordLinksController.AccessPage(
                new PageRequest(1, 10),
                [new AccessMember(2, "Robin", "robin@example.test", "Contributor", Created, [])],
                1
            ),
            null => null,
            _ when type == typeof(CourseDto) => Course,
            _ when type == typeof(TopicDto) => Topic,
            _ when type == typeof(CardDto) => Card,
            _ when type == typeof(ListResponse<CourseDto>) => List(Course, "/api/v1/courses"),
            _ when type == typeof(ListResponse<TopicDto>) => List(
                Topic,
                "/api/v1/courses/1/topics"
            ),
            _ when type == typeof(ListResponse<CardDto>) => List(Card, "/api/v1/topics/1/cards"),
            _ when type == typeof(CourseOverviewDto) => new CourseOverviewDto(
                Course,
                1,
                12,
                3,
                States,
                new DifficultyMixDto(2.4, 4),
                [new TopicOverviewDto(1, Topic.Title, 1, 12, 3)]
            ),
            _ when type == typeof(DashboardDto) => new DashboardDto(
                3,
                4,
                2,
                6,
                1,
                States,
                [
                    new DashboardCourseDto(
                        1,
                        Course.Code,
                        Course.Title,
                        Course.Visibility,
                        null,
                        1,
                        12,
                        3,
                        4,
                        2,
                        6
                    ),
                ]
            ),
            _ when type == typeof(ReviewQueueDto) => new ReviewQueueDto(
                [
                    new ReviewQueueItemDto(
                        Card,
                        new() { ["review"] = Links.Post("/api/v1/cards/1/review") }
                    ),
                ],
                1
            ),
            _ when type == typeof(CardReviewDto) => new CardReviewDto(
                Card,
                "good",
                Due,
                3,
                Created
            ),
            _ when type == typeof(CardImportDto) => new CardImportDto(1, [Card]),
            _ when type == typeof(DiagnosticsChoiceDto) => new DiagnosticsChoiceDto(true),
            _ when type == typeof(ProfileDto) => new ProfileDto(
                1,
                "learner@example.com",
                "Example Learner",
                "Contributor",
                Created,
                1,
                false,
                "book"
            ),
            _ when type == typeof(AuthResponse) => new AuthResponse(
                "EXAMPLE_ACCESS_TOKEN",
                "EXAMPLE_REFRESH_TOKEN",
                new UserDto(1, "learner@example.com", "Example Learner", "Contributor"),
                "EXAMPLE_CSRF_TOKEN"
            ),
            _ when type == typeof(List<SessionDto>) => new List<SessionDto>
            {
                new(
                    Guid.Parse("7c9e6679-7425-40de-944b-e07fc1f90ae7"),
                    Created,
                    Created,
                    Created.AddDays(7),
                    2,
                    true,
                    true,
                    "Firefox on Windows"
                ),
            },
            _ when type == typeof(TotpStatusDto) => new TotpStatusDto(true, false),
            _ when type == typeof(TotpSetupDto) => new TotpSetupDto(
                "EXAMPLEBASE32SECRET",
                "otpauth://totp/Recall:learner@example.com?secret=EXAMPLEBASE32SECRET&issuer=Recall",
                "data:image/png;base64,EXAMPLE"
            ),
            _ when type == typeof(LibraryDto) => new LibraryDto(
                new LibraryMeDto(
                    1,
                    "Example Learner",
                    "learner@example.com",
                    "Contributor",
                    "book",
                    false,
                    false
                ),
                [new LibraryUserDto(1, "Example Learner", "book", false)],
                [
                    new LibraryCourseDto(
                        1,
                        Course.Code,
                        Course.Title,
                        Course.Description,
                        Course.Visibility,
                        1,
                        null,
                        "globe",
                        new DateTimeOffset(Created).ToUnixTimeMilliseconds(),
                        new DateTimeOffset(Created).ToUnixTimeMilliseconds(),
                        false
                    ),
                ],
                [new LibraryTopicDto(1, 1, Topic.Title, Topic.Summary, 1)],
                [
                    new LibraryCardDto(
                        1,
                        1,
                        Card.Question,
                        Card.Answer,
                        Card.Hint!,
                        2,
                        Card.Tags,
                        "Review",
                        3,
                        3,
                        2,
                        new()
                        {
                            ["again"] = 0,
                            ["hard"] = 4,
                            ["good"] = 8,
                            ["easy"] = 10,
                        }
                    ),
                ],
                true
            ),
            _ when type == typeof(MediaDto) => new MediaDto("media/3f9a1c04b7e2.webp"),
            _ => null,
        };

    private static ListResponse<T> List<T>(T item, string href) =>
        new(
            [item],
            new() { ["self"] = Links.Self($"{href}?page=1&pageSize=10") },
            new PagedMeta(1, 10, 1, 1)
        );
}
