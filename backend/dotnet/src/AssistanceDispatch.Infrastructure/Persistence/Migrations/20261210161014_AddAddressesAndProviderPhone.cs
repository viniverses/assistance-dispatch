using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AssistanceDispatch.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAddressesAndProviderPhone : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "phone_number",
                table: "providers",
                type: "character varying(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "destination_address",
                table: "assistance_requests",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "origin_address",
                table: "assistance_requests",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "phone_number",
                table: "providers");

            migrationBuilder.DropColumn(
                name: "destination_address",
                table: "assistance_requests");

            migrationBuilder.DropColumn(
                name: "origin_address",
                table: "assistance_requests");
        }
    }
}
