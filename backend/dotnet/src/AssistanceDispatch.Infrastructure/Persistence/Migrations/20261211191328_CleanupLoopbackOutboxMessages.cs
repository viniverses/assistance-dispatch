using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AssistanceDispatch.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CleanupLoopbackOutboxMessages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                WITH poisoned AS (
                    DELETE FROM "OutboxMessage"
                    WHERE "DestinationAddress" LIKE 'loopback://%'
                    RETURNING "OutboxId"
                )
                DELETE FROM "OutboxState" s
                WHERE s."OutboxId" IN (
                    SELECT DISTINCT "OutboxId"
                    FROM poisoned
                    WHERE "OutboxId" IS NOT NULL
                )
                AND NOT EXISTS (
                    SELECT 1
                    FROM "OutboxMessage" m
                    WHERE m."OutboxId" = s."OutboxId"
                );
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {

        }
    }
}
