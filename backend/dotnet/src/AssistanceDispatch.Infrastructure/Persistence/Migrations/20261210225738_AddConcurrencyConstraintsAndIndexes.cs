using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AssistanceDispatch.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddConcurrencyConstraintsAndIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_providers_availability",
                table: "providers");

            migrationBuilder.DropIndex(
                name: "ix_assistance_requests_status",
                table: "assistance_requests");

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "providers",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "assistance_requests",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.CreateIndex(
                name: "ix_providers_active_request_id_unique",
                table: "providers",
                column: "active_request_id",
                unique: true,
                filter: "active_request_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_providers_available_location",
                table: "providers",
                column: "location_updated_at",
                filter: "is_available = TRUE AND active_request_id IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_providers_supported_services_gin",
                table: "providers",
                column: "supported_services")
                .Annotation("Npgsql:IndexMethod", "GIN");

            migrationBuilder.CreateIndex(
                name: "IX_assistance_requests_accepted_provider_id",
                table: "assistance_requests",
                column: "accepted_provider_id");

            migrationBuilder.CreateIndex(
                name: "ix_assistance_requests_insured_id",
                table: "assistance_requests",
                column: "insured_id");

            migrationBuilder.CreateIndex(
                name: "ix_assistance_requests_status_created_at",
                table: "assistance_requests",
                columns: new[] { "status", "created_at" },
                descending: new[] { false, true });

            migrationBuilder.AddForeignKey(
                name: "fk_assistance_requests_accepted_provider_id",
                table: "assistance_requests",
                column: "accepted_provider_id",
                principalTable: "providers",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "fk_providers_active_request_id",
                table: "providers",
                column: "active_request_id",
                principalTable: "assistance_requests",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_assistance_requests_accepted_provider_id",
                table: "assistance_requests");

            migrationBuilder.DropForeignKey(
                name: "fk_providers_active_request_id",
                table: "providers");

            migrationBuilder.DropIndex(
                name: "ix_providers_active_request_id_unique",
                table: "providers");

            migrationBuilder.DropIndex(
                name: "ix_providers_available_location",
                table: "providers");

            migrationBuilder.DropIndex(
                name: "ix_providers_supported_services_gin",
                table: "providers");

            migrationBuilder.DropIndex(
                name: "IX_assistance_requests_accepted_provider_id",
                table: "assistance_requests");

            migrationBuilder.DropIndex(
                name: "ix_assistance_requests_insured_id",
                table: "assistance_requests");

            migrationBuilder.DropIndex(
                name: "ix_assistance_requests_status_created_at",
                table: "assistance_requests");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "providers");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "assistance_requests");

            migrationBuilder.CreateIndex(
                name: "ix_providers_availability",
                table: "providers",
                columns: new[] { "is_available", "active_request_id" });

            migrationBuilder.CreateIndex(
                name: "ix_assistance_requests_status",
                table: "assistance_requests",
                column: "status");
        }
    }
}
