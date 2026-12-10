using System.Text.Json.Nodes;
using AssistanceDispatch.Api.Endpoints;
using AssistanceDispatch.Application.UseCases.Pricing;
using AssistanceDispatch.Application.UseCases.Providers;
using AssistanceDispatch.Application.UseCases.Requests;
using Microsoft.OpenApi;

namespace AssistanceDispatch.Api.OpenApi;

internal static class OpenApiConfiguration
{
    public static IServiceCollection AddApiOpenApi(this IServiceCollection services)
    {
        services.AddOpenApi("v1", options =>
        {
            options.AddDocumentTransformer((document, _, _) =>
            {
                document.Info = new OpenApiInfo
                {
                    Title = "Assistance Dispatch API",
                    Version = "v1",
                    Description =
                        "Vehicle assistance dispatch platform connecting insured drivers to roadside providers " +
                        "(tow trucks, flatbeds, and taxis) with geospatial search, atomic acceptance, and distance-based pricing."
                };

                document.Tags = new HashSet<OpenApiTag>
                {
                    new()
                    {
                        Name = "Pricing",
                        Description = "Distance-based fare estimation using service-specific tariffs."
                    },
                    new()
                    {
                        Name = "Assistance Requests",
                        Description = "Creation, status tracking, atomic provider acceptance, and cancellation of assistance requests."
                    },
                    new()
                    {
                        Name = "Providers",
                        Description = "Provider registration, availability toggling, and real-time GPS location updates."
                    }
                };

                return Task.CompletedTask;
            });

            options.AddSchemaTransformer((schema, context, _) =>
            {
                var exampleJson = GetExampleJson(context.JsonTypeInfo.Type);
                if (exampleJson is not null)
                {
                    schema.Example = JsonNode.Parse(exampleJson);
                }

                return Task.CompletedTask;
            });
        });

        return services;
    }

    private static string? GetExampleJson(Type type)
    {
        if (type == typeof(EstimatePriceQuery))
        {
            return """
            {
              "serviceType": "TowTruck",
              "originLatitude": -23.55052,
              "originLongitude": -46.633308,
              "destinationLatitude": -23.561414,
              "destinationLongitude": -46.6558819
            }
            """;
        }

        if (type == typeof(EstimatePriceResult))
        {
            return """
            {
              "distanceKilometers": 2.532,
              "estimatedAmount": 95.00,
              "currency": "BRL"
            }
            """;
        }

        if (type == typeof(CreateAssistanceRequestCommand))
        {
            return """
            {
              "insuredId": "01945000-0000-7000-8000-000000000001",
              "serviceType": "TowTruck",
              "originLatitude": -23.55052,
              "originLongitude": -46.633308,
              "originAddress": "Praca da Se, Sao Paulo - SP",
              "destinationLatitude": -23.561414,
              "destinationLongitude": -46.6558819,
              "destinationAddress": "Av. Paulista, 1578 - Sao Paulo - SP",
              "vehiclePlate": "ABC1D23",
              "vehicleModel": "Toyota Corolla",
              "vehicleColor": "White"
            }
            """;
        }

        if (type == typeof(CreateAssistanceRequestResult))
        {
            return """
            {
              "requestId": "01945000-0000-7000-8000-000000000100",
              "status": "Searching",
              "estimatedAmount": 95.00,
              "currency": "BRL"
            }
            """;
        }

        if (type == typeof(AcceptRequestBody) || type == typeof(DeclineRequestBody) || type == typeof(StartServiceBody))
        {
            return """
            {
              "providerId": "01945000-0000-7000-8000-000000000200"
            }
            """;
        }

        if (type == typeof(CompleteServiceBody))
        {
            return """
            {
              "providerId": "01945000-0000-7000-8000-000000000200",
              "actualDistanceKilometers": 12.4
            }
            """;
        }

        if (type == typeof(CompleteServiceResult))
        {
            return """
            {
              "requestId": "01945000-0000-7000-8000-000000000100",
              "finalAmount": 140.60,
              "currency": "BRL"
            }
            """;
        }

        if (type == typeof(AcceptAssistanceRequestResult))
        {
            return """
            {
              "accepted": true,
              "message": "Request accepted successfully."
            }
            """;
        }

        if (type == typeof(CancelRequestBody))
        {
            return """
            {
              "reason": "Insured resolved the issue"
            }
            """;
        }

        if (type == typeof(RegisterProviderCommand))
        {
            return """
            {
              "name": "Carlos Tow Services",
              "supportedServices": ["TowTruck", "Flatbed"],
              "phoneNumber": "+55 11 99876-5432"
            }
            """;
        }

        if (type == typeof(RegisterProviderResult))
        {
            return """
            {
              "providerId": "01945000-0000-7000-8000-000000000200",
              "name": "Carlos Tow Services",
              "isAvailable": false
            }
            """;
        }

        if (type == typeof(UpdateAvailabilityBody))
        {
            return """
            {
              "isAvailable": true
            }
            """;
        }

        if (type == typeof(UpdateLocationBody))
        {
            return """
            {
              "latitude": -23.551,
              "longitude": -46.634
            }
            """;
        }

        return null;
    }
}
