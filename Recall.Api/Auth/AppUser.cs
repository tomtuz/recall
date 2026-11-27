namespace Recall.Api.Auth;

public class AppUser
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string Role { get; set; } = "Contributor"; // Guest is unauthenticated, never stored
    public string PasswordHash { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}
