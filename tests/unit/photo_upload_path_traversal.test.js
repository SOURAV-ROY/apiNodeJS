const path = require("path");
const {
  bootcampPhotoUpload,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const Bootcamp = require("../../src/modules/bootcamps/bootcamp.model");

describe("Bootcamp Photo Upload Path Traversal Prevention", () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      params: { id: "60d5ec49f1b2c80015f8e001" },
      user: { id: "user123", role: "user" },
      files: {},
    };
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
    process.env.MAX_FILE_UPLOAD = 1000000;
    process.env.FILE_UPLOAD_PATH = "./public/uploads";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should sanitize filename with path traversal sequences and extract the correct extension", async () => {
    vi.spyOn(Bootcamp, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: "60d5ec49f1b2c80015f8e001",
          user: { toString: () => "user123" },
        }),
      }),
    });
    vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({});

    const mockMv = vi.fn().mockResolvedValue(undefined);

    req.files = {
      file: {
        name: "../../../etc/passwd.png",
        mimetype: "image/png",
        size: 1000,
        mv: mockMv,
      },
    };

    await bootcampPhotoUpload(req, res, next);

    expect(next).not.toHaveBeenCalled();
    //     sentinel/fix-bootcamp-user-schema-authorization-1347152347538683621
    //     sentinel/prevent-admin-self-demotion-9178754681000968741

    const expectedPath = path.join(
      process.env.FILE_UPLOAD_PATH,
      "photo_60d5ec49f1b2c80015f8e001.png",
    );
    expect(mockMv).toHaveBeenCalledWith(expectedPath);
  });
});
