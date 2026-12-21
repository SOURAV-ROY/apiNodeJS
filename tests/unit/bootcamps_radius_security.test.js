const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/infrastructure/geocoder", () => ({
  geocode: vi.fn(),
}));

const {
  getBootcampsInRadius,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const geocoder = require("../../src/infrastructure/geocoder");

describe("Bootcamps Controller - getBootcampsInRadius Security & Error Handling", () => {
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
    const errorPassed = next.mock.calls[0][0];
    expect(errorPassed.statusCode).toBe(404);
    expect(errorPassed.message).toContain(
      "No location found for provided zipcode 00000",
    );
  });

  it("should return a 404 ErrorResponse when geocoder returns null or undefined", async () => {
    geocoder.geocode.mockResolvedValue(null);

    const req = {
      params: {
        zipcode: "invalid",
        distance: "10",
      },
    };
    const res = {};
    const next = vi.fn();

    await getBootcampsInRadius(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const errorPassed = next.mock.calls[0][0];
    expect(errorPassed.statusCode).toBe(404);
  });
});
