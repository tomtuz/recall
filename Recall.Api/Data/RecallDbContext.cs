using Microsoft.EntityFrameworkCore;
using Recall.Api.Auth;
using Recall.Api.Cards;
using Recall.Api.Courses;
using Recall.Api.Pictures;
using Recall.Api.Study;
using Recall.Api.Topics;

namespace Recall.Api.Data;

public class RecallDbContext(DbContextOptions<RecallDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<Topic> Topics => Set<Topic>();
    public DbSet<Card> Cards => Set<Card>();
    public DbSet<ReviewReceipt> ReviewReceipts => Set<ReviewReceipt>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<MediaFile> Media => Set<MediaFile>();
    public DbSet<PictureGrant> PictureGrants => Set<PictureGrant>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AppUser>(e =>
        {
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Icon).HasMaxLength(40);
        });

        modelBuilder.Entity<Course>(e =>
        {
            // also when one request promotes a course while another makes it private
            e.ToTable(t =>
                t.HasCheckConstraint(
                    "CK_Courses_PromotedIsPublic",
                    "NOT \"Promoted\" OR \"Visibility\" = 1"
                )
            );
            e.HasIndex(c => c.Code).IsUnique();
            e.Property(c => c.Icon).HasMaxLength(40);
            e.Property(c => c.Promoted).HasDefaultValue(false);
            e.HasOne(c => c.Owner)
                .WithMany()
                .HasForeignKey(c => c.OwnerId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Course>()
                .WithMany()
                .HasForeignKey(c => c.CopiedFromId)
                .OnDelete(DeleteBehavior.SetNull);
            // One copy per user and source course (the copy endpoint answers 409 otherwise).
            e.HasIndex(c => new { c.OwnerId, c.CopiedFromId })
                .IsUnique()
                .HasFilter("\"CopiedFromId\" IS NOT NULL");
        });

        modelBuilder.Entity<Topic>(e =>
        {
            e.HasIndex(t => new { t.CourseId, t.Position });
            e.HasOne(t => t.Course)
                .WithMany(c => c.Topics)
                .HasForeignKey(t => t.CourseId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Card>(e =>
        {
            e.HasIndex(c => c.DueAt);
            e.HasIndex(c => new { c.TopicId });
            e.HasOne(c => c.Topic)
                .WithMany(t => t.Cards)
                .HasForeignKey(c => c.TopicId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ReviewReceipt>(e =>
        {
            e.HasKey(r => new { r.UserId, r.OperationId });
            e.Property(r => r.AppliedRating).HasMaxLength(5);
            e.HasOne<AppUser>()
                .WithMany()
                .HasForeignKey(r => r.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Card>()
                .WithMany()
                .HasForeignKey(r => r.CardId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<MediaFile>(e =>
        {
            e.Property(m => m.Id).HasMaxLength(12);
            e.HasOne<AppUser>()
                .WithMany()
                .HasForeignKey(m => m.OwnerId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<PictureGrant>(e =>
        {
            e.HasIndex(g => new { g.MediaId, g.UserId }).IsUnique();
            e.HasIndex(g => new { g.MediaId, g.CourseId }).IsUnique();
            e.HasOne<MediaFile>()
                .WithMany()
                .HasForeignKey(g => g.MediaId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne<AppUser>()
                .WithMany()
                .HasForeignKey(g => g.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(g => g.Course)
                .WithMany()
                .HasForeignKey(g => g.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RefreshToken>(e =>
        {
            e.HasIndex(t => t.TokenHash).IsUnique();
            e.HasIndex(t => t.FamilyId);
            e.Property(t => t.Device).HasMaxLength(60);
            e.HasOne(t => t.User)
                .WithMany()
                .HasForeignKey(t => t.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
