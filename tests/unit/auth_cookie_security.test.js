const { logout } = require("../../src/modules/auth/auth.controller");

describe("Auth Controller Cookie Security", () => {
  let req, res, next;

  beforeEach(() => {
    req = {};
    res = {
      cookie: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    next = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should set secure cookie options on logout (httpOnly, sameSite: strict, path: /)", async () => {
    await logout(req, res, next);

    expect(res.cookie).toHaveBeenCalledWith(
      "token",
      "none",
      expect.objectContaining({
        httpOnly: true,
        sameSite: "strict",
        path: "/",
      }),
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
