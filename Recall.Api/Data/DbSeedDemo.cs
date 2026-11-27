using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Courses;
using Recall.Api.Topics;

namespace Recall.Api.Data;

/// <summary>
/// Extra seed rows so paging and filtering show visible differences in a demo:
/// 12 courses, 6 topics in "Web Application Design", 9 cards in "HTTP status codes".
/// </summary>
public static class DbSeedDemo
{
    public static void Add(RecallDbContext db, AppUser admin, Course webCourse)
    {
        var now = DateTime.UtcNow;

        Course NewCourse(string code, string title, string description, CourseVisibility visibility) =>
            new()
            {
                Code = code,
                Title = title,
                Description = description,
                Visibility = visibility,
                Owner = admin,
                CreatedAt = now,
                UpdatedAt = now,
            };

        Topic NewTopic(Course course, string title, int position, string summary) =>
            new()
            {
                Course = course,
                Title = title,
                Position = position,
                Summary = summary,
                CreatedAt = now,
                UpdatedAt = now,
            };

        Card NewCard(Topic topic, string question, string answer, string hint, int difficulty, string tags) =>
            new()
            {
                Topic = topic,
                Question = question,
                Answer = answer,
                Hint = hint,
                Difficulty = difficulty,
                Tags = tags,
                CreatedAt = now,
                UpdatedAt = now,
            };

        // Six more courses: the admin's course list spans several pages at pageSize=5.
        var extraCourses = new (string Code, string Title, string Description, CourseVisibility Visibility, string Topic, string Q, string A)[]
        {
            ("NET-201", "Computer Networks", "OSI layers, TCP/IP and routing.", CourseVisibility.Public,
                "Transport layer", "What does TCP add on top of IP?", "Reliable, ordered delivery with retransmission and flow control."),
            ("OS-202", "Operating Systems", "Processes, threads, memory and scheduling.", CourseVisibility.Public,
                "Processes and threads", "How does a thread differ from a process?", "Threads share their process's memory; processes have separate address spaces."),
            ("TEST-301", "Software Testing", "Unit, integration and end-to-end testing.", CourseVisibility.Public,
                "Test levels", "What does an integration test check?", "That several components work together, e.g. an API with its database."),
            ("CLOUD-1", "Cloud Deployment", "Containers, hosting and configuration.", CourseVisibility.Public,
                "Containers", "Why run PostgreSQL in a Docker container during development?", "Same version everywhere, isolated, started and removed with one command."),
            ("DS-101", "Data Structures", "Lists, trees, hash tables and graphs.", CourseVisibility.Private,
                "Hash tables", "What is the average lookup cost of a hash table?", "O(1): the key's hash points straight at its bucket."),
            ("SEC-101", "Web Security Basics", "Injection, XSS, CSRF and access control.", CourseVisibility.Private,
                "Injection", "How does a parameterized query stop SQL injection?", "Values travel separately from the SQL text, so they are never executed as code."),
        };
        foreach (var e in extraCourses)
        {
            var course = NewCourse(e.Code, e.Title, e.Description, e.Visibility);
            var topic = NewTopic(course, e.Topic, 1, $"Core ideas of {e.Topic.ToLowerInvariant()}.");
            db.Cards.Add(NewCard(topic, e.Q, e.A, "Key idea.", 2, e.Code.ToLowerInvariant()));
        }

        // Four more topics in "Web Application Design" (positions after REST principles, Authentication).
        var statusTopic = NewTopic(webCourse, "HTTP status codes", 3, "Which code answers which situation.");
        var hypermediaTopic = NewTopic(webCourse, "Hypermedia (HATEOAS)", 4, "Responses carry links to the next possible actions.");
        var pagingTopic = NewTopic(webCourse, "Pagination and filtering", 5, "page, pageSize, search and filter parameters.");
        var tokenTopic = NewTopic(webCourse, "JWT and refresh tokens", 6, "Short access tokens, long rotating refresh tokens.");

        db.Cards.AddRange(
            NewCard(statusTopic, "When does the API answer 200 OK?", "A GET or PATCH succeeded and the body holds the resource.", "Success with a body.", 1, "http,2xx"),
            NewCard(statusTopic, "When does the API answer 201 Created?", "A POST created a resource; the Location header points at it.", "POST /courses.", 1, "http,2xx"),
            NewCard(statusTopic, "When does the API answer 204 No Content?", "A DELETE (or logout) succeeded and there is nothing to return.", "Empty body.", 2, "http,2xx"),
            NewCard(statusTopic, "When does the API answer 400 Bad Request?", "The request is malformed or a value breaks a rule: page=a, page=0, empty title.", "Client sent bad input.", 2, "http,4xx"),
            NewCard(statusTopic, "When does the API answer 401 Unauthorized?", "No valid access token: missing, expired or forged.", "Who are you?", 2, "http,4xx,auth"),
            NewCard(statusTopic, "When does the API answer 403 Forbidden?", "The user is known but may not do this, e.g. edit another user's public course.", "You may not.", 3, "http,4xx,auth"),
            NewCard(statusTopic, "When does the API answer 404 Not Found?", "The id or URL does not exist, or the course is private to someone else.", "No such resource.", 2, "http,4xx"),
            NewCard(statusTopic, "When does the API answer 409 Conflict?", "The request clashes with current data: deleting a topic that still has cards.", "Children first.", 3, "http,4xx"),
            NewCard(statusTopic, "Why must the API never answer 500?", "500 means an unhandled server bug; every client mistake gets a 4xx instead.", "Server fault.", 3, "http,5xx"),
            NewCard(hypermediaTopic, "What is hypermedia in a REST response?", "Links inside the response (links.self, links.topics, links.next) telling the client what it can do next.", "HATEOAS.", 3, "rest,hypermedia"),
            NewCard(hypermediaTopic, "Which links does a course carry?", "self, update, delete, topics, createTopic and overview.", "GET /courses/1.", 2, "rest,hypermedia"),
            NewCard(pagingTopic, "What does pageSize change?", "How many items one page holds (1-100, default 10); meta.totalPages changes with it.", "Items per page.", 1, "paging"),
            NewCard(pagingTopic, "What happens with page=999?", "200 with an empty data list: the page exists as a question, it just has no items.", "Past the end.", 2, "paging"),
            NewCard(tokenTopic, "How long does an access token live?", "15 minutes; the refresh token lives 7 days and is rotated on every use.", "Short vs long.", 2, "jwt,auth"),
            NewCard(tokenTopic, "What does logout do to the refresh token?", "Revokes it in the database, so it can no longer get new access tokens.", "Server-side.", 3, "jwt,auth")
        );
    }
}
