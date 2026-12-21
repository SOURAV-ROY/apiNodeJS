const { mockCjs } = require("../helpers/cjsMock");
const sendEmail = vi.fn().mockResolvedValue(true);
mockCjs(__filename, "../../src/infrastructure/mail", () => sendEmail);

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const connectDB = require("../../src/infrastructure/db");
const { Bootcamp, Course, Review, User } = require("../../src/modules/models");
const {
  updateBootcamp,
  bootcampPhotoUpload,
} = require("../../src/modules/bootcamps/bootcamp.controller");
const { createUser } = require("../../src/modules/users/user.controller");
const { forgotPassword } = require("../../src/modules/auth/auth.controller");
const geocoder = require("../../src/infrastructure/geocoder");
const { importData } = require("../../scripts/seeder");

describe("Models, Controllers & Seeder Production Guarantees", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe("Bootcamp & User schema metadata", () => {
    it("indexes Bootcamp.slug and defaults photo to 'no-photo.jpg'", () => {
      expect(Bootcamp.schema.path("slug").options.index).toBe(true);
      expect(Bootcamp.schema.path("photo").options.default).toBe(
        "no-photo.jpg",
      );
    });

    it("enables timestamps on User and validates modern email formats", () => {
      expect(User.schema.options.timestamps).toBe(true);

      const validEmails = [
        "first.last@company.io",
        "name+tag@sub.domain.dev",
        "user-1@my-org.info",
      ];
      for (const email of validEmails) {
        const user = new User({
          name: "Modern User",
          email,
          password: "Password123!",
        });
        expect(user.validateSync()).toBeUndefined();
      }

      const invalidUser = new User({
        name: "Bad Email",
        email: "not..valid@example",
        password: "Password123!",
      });
      expect(invalidUser.validateSync().errors.email).toBeDefined();
    });
  });

  describe("Bootcamp cascade delete (MongoDB integration)", () => {
    beforeAll(async () => {
      await connectDB();
    });

    afterAll(async () => {
      await mongoose.connection.close();
    });

    it("deletes both related Course and Review documents on bootcamp.deleteOne()", async () => {
      const owner = await User.create({
        name: "Cascade Owner",
        email: `cascade_owner_${Date.now()}@company.io`,
        password: "Password123!",
        role: "publisher",
      });
      const reviewer = await User.create({
        name: "Cascade Reviewer",
        email: `cascade_reviewer_${Date.now()}@company.io`,
        password: "Password123!",
        role: "user",
      });

      const bootcamp = await Bootcamp.create({
        name: `Cascade Bootcamp ${Date.now()}`,
        description: "Tests cascading deletes",
        address: "100 Main St, Boston, MA",
        careers: ["Web Development"],
        user: owner._id,
        location: { type: "Point", coordinates: [-71.05, 42.36] },
      });

      // Confirm timestamps are populated on persisted User document
      expect(owner.createdAt).toBeInstanceOf(Date);
      expect(owner.updatedAt).toBeInstanceOf(Date);

      await Course.create({
        title: "Cascade Course",
        description: "Should be removed",
        weeks: "4",
        tuition: 1000,
        minimumSkill: "beginner",
        bootcamp: bootcamp._id,
        user: owner._id,
      });

      await Review.create({
        title: "Cascade Review",
        text: "Should also be removed",
        rating: 9,
        bootcamp: bootcamp._id,
        user: reviewer._id,
      });

      await bootcamp.deleteOne();

      const remainingCourses = await Course.countDocuments({
        bootcamp: bootcamp._id,
      });
      const remainingReviews = await Review.countDocuments({
        bootcamp: bootcamp._id,
      });
      expect(remainingCourses).toBe(0);
      expect(remainingReviews).toBe(0);

      await User.deleteMany({ _id: { $in: [owner._id, reviewer._id] } });
    });
  });

  describe("updateBootcamp slug & geocode behavior", () => {
    it("regenerates slug when name changes and re-geocodes when address changes", async () => {
      vi.spyOn(Bootcamp, "findById").mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({ _id: "b1", user: "u1" }),
        }),
      });
      const updateSpy = vi
        .spyOn(Bootcamp, "findByIdAndUpdate")
        .mockResolvedValue({ _id: "b1", name: "New Awesome Camp" });
      vi.spyOn(geocoder, "geocode").mockResolvedValue([
        {
          longitude: -71.1047,
          latitude: 42.3505,
          formattedAddress: "233 Bay State Rd, Boston, MA 02215",
          streetName: "Bay State Rd",
          city: "Boston",
          stateCode: "MA",
          zipcode: "02215",
          countryCode: "US",
        },
      ]);

      const req = {
        params: { id: "b1" },
        user: { id: "u1", role: "publisher" },
        body: {
          name: "New Awesome Camp",
          address: "233 Bay State Rd, Boston, MA",
        },
      };
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      const next = vi.fn();

      await updateBootcamp(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(updateSpy).toHaveBeenCalledWith(
        "b1",
        expect.objectContaining({
          name: "New Awesome Camp",
          slug: "new-awesome-camp",
          location: expect.objectContaining({
            type: "Point",
            coordinates: [-71.1047, 42.3505],
          }),
        }),
        { returnDocument: "after", runValidators: true },
      );
      expect(updateSpy.mock.calls[0][1].address).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("createUser password stripping", () => {
    it("strips password, resetPasswordToken, and resetPasswordExpire from response", async () => {
      vi.spyOn(User, "create").mockResolvedValue({
        toObject: () => ({
          _id: "u1",
          name: "New User",
          email: "new@company.io",
          role: "user",
          password: "$2b$10$hashedpassword",
          resetPasswordToken: "secret-reset",
          resetPasswordExpire: new Date(),
        }),
      });

      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await createUser(
        {
          body: {
            name: "New User",
            email: "new@company.io",
            password: "Password123!",
            role: "user",
          },
        },
        res,
        vi.fn(),
      );

      expect(res.status).toHaveBeenCalledWith(201);
      const sent = res.json.mock.calls[0][0].data;
      expect(sent.password).toBeUndefined();
      expect(sent.resetPasswordToken).toBeUndefined();
      expect(sent.resetPasswordExpire).toBeUndefined();
      expect(sent.email).toBe("new@company.io");
    });
  });

  describe("forgotPassword reset URL protocol handling", () => {
    it("never produces double protocol http://https:// and honors APP_URL", async () => {
      const mockUser = {
        email: "alice@company.io",
        getResetPasswordToken: vi.fn().mockReturnValue("abc123token"),
        save: vi.fn().mockResolvedValue(true),
      };
      vi.spyOn(User, "findOne").mockResolvedValue(mockUser);

      // Case 1: bare hostname from config/config.json
      delete process.env.APP_URL;
      const res1 = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await forgotPassword(
        {
          body: { email: "alice@company.io" },
          protocol: "https",
          get: () => "api.example.com",
        },
        res1,
        vi.fn(),
      );
      const msg1 = sendEmail.mock.calls[0][0].message;
      expect(msg1).toContain(
        "https://bootcamps.vercel.app/api/v1/auth/resetpassword/abc123token",
      );
      expect(msg1).not.toMatch(/https?:\/\/https?:\/\//);

      // Case 2: APP_URL override
      process.env.APP_URL = "https://custom.bootcamps.dev/";
      const res2 = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await forgotPassword(
        {
          body: { email: "alice@company.io" },
          protocol: "http",
          get: () => "localhost:5000",
        },
        res2,
        vi.fn(),
      );
      const msg2 = sendEmail.mock.calls[1][0].message;
      expect(msg2).toContain(
        "https://custom.bootcamps.dev/api/v1/auth/resetpassword/abc123token",
      );
      expect(msg2).not.toMatch(/https?:\/\/https?:\/\//);
    });
  });

  describe("bootcampPhotoUpload security & directory creation", () => {
    const setupOwner = () => {
      vi.spyOn(Bootcamp, "findById").mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({
            _id: "60d5ec49f1b2c80015f8e001",
            user: "owner1",
          }),
        }),
      });
      vi.spyOn(Bootcamp, "findByIdAndUpdate").mockResolvedValue({});
    };

    it("rejects image/svg+xml as an XSS vector", async () => {
      setupOwner();
      const next = vi.fn();
      await bootcampPhotoUpload(
        {
          params: { id: "60d5ec49f1b2c80015f8e001" },
          user: { id: "owner1", role: "publisher", name: "Owner" },
          files: {
            file: {
              name: "evil.svg",
              mimetype: "image/svg+xml",
              size: 100,
              mv: vi.fn(),
            },
          },
        },
        { status: vi.fn().mockReturnThis(), json: vi.fn() },
        next,
      );
      expect(next.mock.calls[0][0].statusCode).toBe(400);
    });

    it("auto-creates missing upload directory and respects default 1_000_000 MAX_FILE_UPLOAD", async () => {
      setupOwner();
      delete process.env.MAX_FILE_UPLOAD;
      const tmpUploadDir = path.join(
        __dirname,
        "tmp_upload_dir_check_" + Date.now(),
      );
      process.env.FILE_UPLOAD_PATH = tmpUploadDir;
      const mkdirSpy = vi
        .spyOn(fs.promises, "mkdir")
        .mockResolvedValue(undefined);

      // Oversized against default 1_000_000 limit
      const nextTooBig = vi.fn();
      await bootcampPhotoUpload(
        {
          params: { id: "60d5ec49f1b2c80015f8e001" },
          user: { id: "owner1", role: "publisher", name: "Owner" },
          files: {
            file: {
              name: "big.png",
              mimetype: "image/png",
              size: 1_000_001,
              mv: vi.fn(),
            },
          },
        },
        { status: vi.fn().mockReturnThis(), json: vi.fn() },
        nextTooBig,
      );
      expect(nextTooBig.mock.calls[0][0].statusCode).toBe(400);
      expect(nextTooBig.mock.calls[0][0].message).toContain("1000000");

      // Valid file triggers recursive mkdir and single-arg mv promise
      const mvMock = vi.fn().mockResolvedValue(undefined);
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await bootcampPhotoUpload(
        {
          params: { id: "60d5ec49f1b2c80015f8e001" },
          user: { id: "owner1", role: "publisher", name: "Owner" },
          files: {
            file: {
              name: "valid.webp",
              mimetype: "image/webp",
              size: 500,
              mv: mvMock,
            },
          },
        },
        res,
        vi.fn(),
      );
      expect(mkdirSpy).toHaveBeenCalledWith(path.resolve(tmpUploadDir), {
        recursive: true,
      });
      expect(mvMock).toHaveBeenCalledWith(
        path.join(tmpUploadDir, "photo_60d5ec49f1b2c80015f8e001.webp"),
      );
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("seeder.js importData dependency ordering", () => {
    it("creates users -> bootcamps -> courses -> reviews in order and halts on failure", async () => {
      const callOrder = [];
      vi.spyOn(User, "create").mockImplementation(async () => {
        callOrder.push("users");
        return [{ _id: "u1" }];
      });
      vi.spyOn(Bootcamp, "create").mockImplementation(async () => {
        callOrder.push("bootcamps");
        return [{ _id: "b1" }];
      });
      vi.spyOn(Course, "create").mockImplementation(async () => {
        callOrder.push("courses");
        return [{ _id: "c1" }];
      });
      vi.spyOn(Review, "create").mockImplementation(async () => {
        callOrder.push("reviews");
        return [{ _id: "r1" }];
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await importData();
      expect(callOrder).toEqual(["users", "bootcamps", "courses", "reviews"]);

      // Halt on prerequisite batch failure
      callOrder.length = 0;
      const prevExitCode = process.exitCode;
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(Bootcamp, "create").mockResolvedValue([new Error("boom")]);
      await importData();
      expect(callOrder).toEqual(["users"]);
      expect(Course.create).toHaveBeenCalledTimes(1); // Not called again
      process.exitCode = prevExitCode;

      errSpy.mockRestore();
      logSpy.mockRestore();
    });
  });
});
