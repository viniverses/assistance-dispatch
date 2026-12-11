using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AssistanceDispatch.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddEstimatedArrivalMinutes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "estimated_arrival_minutes",
                table: "assistance_requests",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "estimated_arrival_minutes",
                table: "assistance_requests");
        }
    }
}
