namespace Recall.Api.Auth;

public record RegisterRequest(string Email, string Password, string DisplayName);

public record LoginRequest(string Email, string Password);

public record RefreshRequest(string RefreshToken);

public record UserDto(int Id, string Email, string DisplayName, string Role);

public record AuthResponse(string AccessToken, string RefreshToken, UserDto User);
