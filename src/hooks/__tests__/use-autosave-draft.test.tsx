import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAutosaveDraft } from "../use-autosave-draft";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Draft({ value, save }: { value: string; save: (value: string) => Promise<boolean> }) {
  const { status } = useAutosaveDraft({ value, save, delayMs: 1000 });
  return <p>{status}</p>;
}

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useAutosaveDraft", () => {
  it("saves once after typing stops, never the loaded value, and does not repeat a failure", async () => {
    vi.useFakeTimers();
    const save = vi.fn().mockResolvedValue(true);
    const { rerender } = render(<Draft value="a" save={save} />);
    await wait(5000);
    expect(save).not.toHaveBeenCalled();

    rerender(<Draft value="ab" save={save} />);
    await wait(600);
    rerender(<Draft value="abc" save={save} />);
    expect(screen.getByText("pending")).toBeTruthy();
    await wait(600);
    expect(save).not.toHaveBeenCalled();
    await wait(400);
    expect(save.mock.calls).toEqual([["abc"]]);
    expect(screen.getByText("saved")).toBeTruthy();

    save.mockResolvedValue(false);
    rerender(<Draft value="abcd" save={save} />);
    await wait(5000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(screen.getByText("error")).toBeTruthy();
  });
});
