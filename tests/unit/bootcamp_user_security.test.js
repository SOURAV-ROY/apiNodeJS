const { mockCjs } = require("../helpers/cjsMock");
const ActualBootcamp = require("../../src/modules/bootcamps/bootcamp.model");
mockCjs(__filename, "../../src/modules/models", () => ({
  Bootcamp: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
  },
}));

const { Bootcamp } = require("../../src/modules/models");
const {
  updateBootcamp,
  deleteBootcamp,
  bootcampPhotoUpload,
  creteBootcamp,
} = require("../../src/modules/bootcamps/bootcamp.controller");

describe("Bootcamp User Schema and Ownership Authorization Security", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "60d5ec49f1b2c80015f8e001" },
      user: { id: "user123", role: "publisher", name: "Test User" },
      body: { name: "Updated Bootcamp Name" },
      files: {},
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should have user field defined in Bootcamp schema with ref User and required true", () => {
    const userPath = ActualBootcamp.schema.path("user");
    expect(userPath).toBeDefined();
    expect(userPath.options.ref).toBe("User");
    expect(userPath.options.required).toBe(true);
  });

  it("should prevent server crash and return 403 when bootcamp user is undefined in deleteBootcamp", async () => {
    Bootcamp.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
          user: undefined,
        }),
      }),
    });

    updateBootcamp(req, res, next);
    await new Promise(setImmediate);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 403,
      }),
    );
  });

  it("should prevent server crash and return 403 when bootcamp user is undefined in bootcampPhotoUpload", async () => {
    Bootcamp.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
          user: undefined,
        }),
      }),
    });

    bootcampPhotoUpload(req, res, next);
    await new Promise(setImmediate);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 403,
      }),
    );
  });

  it("should chain .select('_id').lean() on Bootcamp.findOne when creating bootcamp", async () => {
    const mockLean = vi.fn().mockResolvedValue(null);
    const mockSelect = vi.fn().mockReturnValue({ lean: mockLean });
    Bootcamp.findOne.mockReturnValue({ select: mockSelect });
    Bootcamp.create.mockResolvedValue({
      _id: "bootcamp123",
      name: "New Bootcamp",
      user: "user123",
    });

    req.body = { name: "New Bootcamp" };

    creteBootcamp(req, res, next);
    await new Promise(setImmediate);

    expect(Bootcamp.findOne).toHaveBeenCalledWith({ user: "user123" });
    expect(mockSelect).toHaveBeenCalledWith("_id");
    expect(mockLean).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("should allow bootcamp update when requesting user matches bootcamp owner", async () => {
    Bootcamp.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
          user: { toString: () => "user123" },
        }),
      }),
    });
    Bootcamp.findByIdAndUpdate.mockResolvedValue({
      _id: "60d5ec49f1b2c80015f8e001",
      name: "Updated Bootcamp Name",
    });

    updateBootcamp(req, res, next);
    await new Promise(setImmediate);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
      }),
    );
  });
});
