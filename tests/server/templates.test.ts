import { describe, expect, it } from "vitest";
import { digestEmail, inviteEmail, notificationEmail, postDueEmail, postPublishedEmail } from "@/lib/server/templates";

const EVIL = `<img src=x onerror="alert('1')">&`;
const post = { workspace: EVIL, title: EVIL, body: EVIL, mediaUrl: EVIL, url: "https://app.test/w/1/planner" };
const all = {
  invite: inviteEmail({ workspace: EVIL, inviter: EVIL, inviterEmail: EVIL, to: EVIL, url: "https://app.test/join/1" }),
  assigned: notificationEmail("assigned", { workspace: EVIL, actor: EVIL, title: EVIL, body: "", url: `https://app.test/"><script>` }),
  mention: notificationEmail("mention", { workspace: EVIL, actor: EVIL, title: EVIL, body: EVIL, url: "https://app.test/x" }),
  digest: digestEmail({ workspace: EVIL, dayLabel: "Monday, 5 January", baseUrl: "https://app.test/w/1", needsUpdate: true, overdue: [{ text: EVIL, note: EVIL, href: `https://app.test/"onclick="x` }], dueToday: [], blockers: [{ text: EVIL }] }),
  due: postDueEmail({ ...post, platforms: ["Instagram"], when: "5 Jan, 9:00 am" }),
  unpublished: postDueEmail({ ...post, platforms: [], when: "5 Jan", problem: "No channel." }),
  published: postPublishedEmail({ ...post, channel: EVIL }),
};

describe("templates", () => {
  it.each(Object.entries(all))("%s escapes everything people typed", (_, m) => {
    expect(m.html).not.toContain("<img");
    expect(m.html).not.toContain("<script");
    expect(m.html).not.toMatch(/\sonclick="/);
    expect(m.html).toContain("&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;");
    expect(m.text).toContain("<img src=x");
    expect(m.text).not.toContain("&lt;");
  });
  it("keeps subjects on one line", () => {
    const m = notificationEmail("mention", { workspace: "W", actor: "A", title: "Hi\r\nBcc: someone@example.com", body: "", url: "https://app.test" });
    expect(m.subject).toBe("Hi Bcc: someone@example.com");
  });
  it("does not let an inviter's name or workspace become a link", () => {
    const m = inviteEmail({ workspace: "Win at https://bad.example/x", inviter: "www.bad.example", inviterEmail: "a@example.com", to: "b@example.com", url: "https://app.test/join/1" });
    expect(m.html + m.text + m.subject).not.toMatch(/bad\.example/);
    expect(m.html.match(/href="[^"]+"/g)).toEqual(['href="https://app.test/join/1"']);
  });
  it("cuts long lists and says how many are left", () => {
    const m = digestEmail({ workspace: "W", dayLabel: "Monday", baseUrl: "https://app.test/w/1", needsUpdate: false, overdue: Array.from({ length: 20 }, (_, i) => ({ text: `Task ${i}` })), dueToday: [], blockers: [] });
    expect(m.text).toContain("And 5 more in the app.");
    expect(m.subject).toBe("W, Monday: 20 overdue");
  });
});
