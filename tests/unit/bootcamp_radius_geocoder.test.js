const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/infrastructure/geocoder", () => ({
  geocode: vi.fn(),
}));

const {
  getBootcampsInRadius,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const geocoder = require("../../src/infrastructure/geocoder");

describe("getBootcampsInRadius - Geocoder Validation", () => {
  it("should return a 404 ErrorResponse when geocoder returns an empty array", async () => {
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
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.message).toContain(
      "No location found for provided zipcode 00000",
    );
  });

  it("should return a 404 ErrorResponse when geocoder returns null", async () => {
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
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.message).toContain(
      "No location found for provided zipcode invalidzip",
    );
  });
});
