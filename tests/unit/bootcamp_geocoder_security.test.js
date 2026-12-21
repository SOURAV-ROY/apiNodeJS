const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/infrastructure/geocoder", () => ({
  geocode: vi.fn(),
}));

const {
  getBootcampsInRadius,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const geocoder = require("../../src/infrastructure/geocoder");
const { ErrorResponse } = require("../../src/shared/errors");

describe("Bootcamp Geocoder Security - Empty Location Handling", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should return 404 ErrorResponse when geocoder returns empty array", async () => {
    geocoder.geocode.mockResolvedValue([]);

    const req = {
      params: {
        zipcode: "00000",
        distance: "10",
      },
    };
    const res = {};
    const next = vi.fn();

    await getBootcampsInRadius(req, res, next);

    expect(geocoder.geocode).toHaveBeenCalledWith("00000");
    expect(next).toHaveBeenCalledTimes(1);
    const errorArg = next.mock.calls[0][0];
    expect(errorArg).toBeInstanceOf(ErrorResponse);
    expect(errorArg.statusCode).toBe(404);
    expect(errorArg.message).toContain(
      "No location found for provided zipcode 00000",
    );
  });

  it("should return 404 ErrorResponse when geocoder returns null or undefined", async () => {
    geocoder.geocode.mockResolvedValue(null);

    const req = {
      params: {
        zipcode: "invalidzip",
        distance: "10",
      },
    };
    const res = {};
    const next = vi.fn();

    await getBootcampsInRadius(req, res, next);

    expect(geocoder.geocode).toHaveBeenCalledWith("invalidzip");
    expect(next).toHaveBeenCalledTimes(1);
    const errorArg = next.mock.calls[0][0];
    expect(errorArg).toBeInstanceOf(ErrorResponse);
    expect(errorArg.statusCode).toBe(404);
    expect(errorArg.message).toContain(
      "No location found for provided zipcode invalidzip",
    );
  });
});
