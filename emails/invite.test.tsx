import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import InviteEmail, { inviteSubject } from "./invite";

describe("InviteEmail", () => {
  it("renders the invite with copy from messages/en.json", async () => {
    const props = InviteEmail.PreviewProps;
    const html = await render(<InviteEmail {...props} />);
    expect(html).toContain("Anna added you to Dream Team&#x27;s 2027 schedule");
    expect(html).toContain("It takes about 5 minutes.");
    expect(html).toContain("https://fillmark.ai/join/preview-token");
    expect(inviteSubject(props)).toBe("Anna added you to Dream Team's 2027 schedule");
  });

  it("shows the sign-in code only when there is one", async () => {
    const { code: _code, ...withoutCode } = InviteEmail.PreviewProps;
    expect(await render(<InviteEmail {...withoutCode} />)).not.toContain("482913");
    expect(await render(<InviteEmail {...InviteEmail.PreviewProps} />)).toContain("482913");
  });
});
