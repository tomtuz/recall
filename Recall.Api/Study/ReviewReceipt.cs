namespace Recall.Api.Study;

// The offline queue has no expiry. Keep only the scheduling decision until card or account deletion.
public sealed class ReviewReceipt
{
    public int UserId { get; set; }
    public Guid OperationId { get; set; }
    public int CardId { get; set; }
    public required string AppliedRating { get; set; }
    public DateTime ReviewedAt { get; set; }
    public DateTime NextDueAt { get; set; }
    public int IntervalDays { get; set; }
}
