import { expect, test } from "vitest";
import { toAddress } from "./address";
import { startWith } from "./accountsApi";

test.each([
  ["acme", "acme"],
  [" Acme Shop ", "acme-shop"],
  ["Đồ Gỗ Việt", "do-go-viet"],
  ["acme.localhost", "acme"],
  ["http://acme.localhost:5180/login", "acme"],
  ["--", ""],
])("the address of %j is %j", (typed, address) => {
  expect(toAddress(typed, "localhost")).toBe(address);
});

test("a sign-in through a provider keeps the page to go back to", () => {
  expect(startWith("google", "/records/a?q=1&w=2")).toBe(
    "/auth/with/google/start?next=%2Frecords%2Fa%3Fq%3D1%26w%3D2",
  );
  expect(startWith("accounts", "/", { again: true, at: "https://acme.example.com" })).toBe(
    "https://acme.example.com/auth/with/accounts/start?next=%2F&again=1",
  );
});
