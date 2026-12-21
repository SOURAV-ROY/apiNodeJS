const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/infrastructure/geocoder", () => ({
  geocode: vi.fn(),
}));

const {
  getBootcampsInRadius,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const geocoder = require("../../src/infrastructure/geocoder");
const ErrorResponse = require("../../src/shared/errors/ErrorResponse");

describe("bootcampsController getBootcampsInRadius - Location Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return a 404 ErrorResponse when geocoder returns an empty array", async () => {
    geocoder.geocode.mockResolvedValue([]);

    const req = {
      params: { zipcode: "00000", distance: "10" },
    };
    const res = {};
    const next = vi.fn();

    await getBootcampsInRadius(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ErrorResponse));
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.message).toContain("No location found");
  });

  it("should return a 404 ErrorResponse when geocoder returns null or undefined", async () => {
    geocoder.geocode.mockResolvedValue(null);

    const req = {
      params: { zipcode: "invalid_zip", distance: "10" },
    };
    const res = {};
    const next = vi.fn();

    await getBootcampsInRadius(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ErrorResponse));
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });
});
