import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import InviteEmail, { inviteSubject } from "./invite";

describe("InviteEmail", () => {
  it("renders the invite with copy from messages/en.json", async () => {
    const props = InviteEmail.PreviewProps;
    const html = await render(<InviteEmail {...props} />);
    expect(html).toContain("Dream Team is planning 2027");
    expect(html).toContain("https://fillmark.ai/join/preview-token");
    expect(inviteSubject(props)).toBe("Anna invited you to plan 2027 with Dream Team");
  });
});
