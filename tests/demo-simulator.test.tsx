// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoSimulator } from "@/components/demo-simulator";
import type {
  DemoPaymentRequest,
  DemoSourceTransaction,
} from "@/services/demo-dashboard";

afterEach(cleanup);

function createRequest(
  id: string,
  status: DemoPaymentRequest["status"],
): DemoPaymentRequest {
  return {
    id,
    eventId: `event-${id}`,
    eventName: `Gallery ${id}`,
    eventSlug: `demo-${id}`,
    guestEmail: `${id}@example.test`,
    amountPaise: 9000,
    status,
    createdAt: "2026-11-30T12:00:00.000Z",
    expiresAt: "2026-11-30T12:05:00.000Z",
  };
}

function renderSimulator(
  requests: DemoPaymentRequest[],
  action: Parameters<typeof DemoSimulator>[0]["action"],
  sourceTransactions: DemoSourceTransaction[] = [],
) {
  return render(
    <DemoSimulator
      action={action}
      events={[]}
      photographerName="Demo Photographer"
      requests={requests}
      simulatorConfigured
      sourceTransactions={sourceTransactions}
    />,
  );
}

describe("demo simulator request selection", () => {
  it("keeps a successful result visible after the request becomes paid", async () => {
    const paidRequest = createRequest("paid", "PENDING");
    const nextRequest = createRequest("next", "PENDING");
    const action = vi.fn(async () => ({
      success: "DEMO SUCCESS: payment confirmed.",
    }));
    const { container, rerender } = renderSimulator(
      [paidRequest, nextRequest],
      action,
    );
    const firstForm = container.querySelector("form");

    expect(firstForm).not.toBeNull();
    await act(async () => {
      fireEvent.submit(firstForm!);
    });

    expect((await screen.findByRole("status")).textContent).toContain(
      "DEMO SUCCESS: payment confirmed.",
    );

    rerender(
      <DemoSimulator
        action={action}
        events={[]}
        photographerName="Demo Photographer"
        requests={[
          { ...paidRequest, status: "PAID" },
          nextRequest,
        ]}
        simulatorConfigured
        sourceTransactions={[]}
      />,
    );

    expect(screen.getByRole("status").textContent).toContain(
      "DEMO SUCCESS: payment confirmed.",
    );
    expect(screen.getByText(/already paid/i)).toBeTruthy();
    expect(screen.getAllByLabelText("Scenario")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Run DEMO scenario/i })).toBeTruthy();
  }, 10_000);

  it("keeps an eligible form available after an action error", async () => {
    const request = createRequest("pending", "PENDING");
    const action = vi.fn().mockResolvedValueOnce({
      error: "The scenario could not be processed.",
    });
    const { container } = renderSimulator([request], action);
    const form = container.querySelector("form");

    expect(form).not.toBeNull();
    await act(async () => {
      fireEvent.submit(form!);
    });

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "The scenario could not be processed.",
      );
    });
    expect(screen.getByLabelText("Scenario")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Run DEMO scenario/i })).toBeTruthy();
  });

  it("shows another eligible target before paid history and keeps its scenario selector available", () => {
    const paidRequest = createRequest("paid", "PAID");
    const pendingRequest = createRequest("pending", "PENDING");
    renderSimulator([paidRequest, pendingRequest], vi.fn());

    const requestCards = screen.getAllByRole("article");
    expect(
      within(requestCards[0]).getByRole("heading", { name: "Gallery pending" }),
    ).toBeTruthy();
    expect(
      within(requestCards[1]).getByRole("heading", { name: "Gallery paid" }),
    ).toBeTruthy();
    expect(screen.getAllByLabelText("Scenario")).toHaveLength(1);
    expect(screen.getByText(/already paid/i)).toBeTruthy();
  });

  it("keeps all scenarios selectable per request without submitting on change", () => {
    const pendingRequest = createRequest("pending", "PENDING");
    const expiredRequest = createRequest("expired", "EXPIRED");
    const action = vi.fn();
    const sourceTransaction: DemoSourceTransaction = {
      id: "source-record",
      transactionId: "DEMO-SOURCE",
      paymentRequestId: "another-request",
      amountPaise: 9000,
      createdAt: "2026-11-30T12:06:00.000Z",
    };
    const { container } = renderSimulator(
      [pendingRequest, expiredRequest],
      action,
      [sourceTransaction],
    );
    const cards = screen.getAllByRole("article");
    const pendingCard = within(cards[0]);
    const expiredCard = within(cards[1]);
    const pendingScenario = pendingCard.getByLabelText(
      "Scenario",
    ) as HTMLSelectElement;
    const expiredScenario = expiredCard.getByLabelText(
      "Scenario",
    ) as HTMLSelectElement;
    const expectedScenarios = [
      "SUCCESSFUL_PAYMENT",
      "UNTRUSTED_EMAIL",
      "LATE_PAYMENT",
      "DUPLICATE_TRANSACTION",
    ];

    expect(Array.from(pendingScenario.options).map((option) => option.value)).toEqual(
      expectedScenarios,
    );
    expect(Array.from(pendingScenario.options).every((option) => !option.disabled))
      .toBe(true);
    expect(Array.from(expiredScenario.options).map((option) => option.value)).toEqual(
      expectedScenarios,
    );

    fireEvent.change(pendingScenario, {
      target: { value: "LATE_PAYMENT" },
    });
    expect(pendingScenario.value).toBe("LATE_PAYMENT");
    expect(
      pendingCard.queryByLabelText(
        "Prior successful DEMO transaction (for duplicate test)",
      ),
    ).toBeNull();
    expect(new FormData(container.querySelector("form")!).get("sourceTransactionRecordId"))
      .toBe("");

    fireEvent.change(expiredScenario, {
      target: { value: "DUPLICATE_TRANSACTION" },
    });
    expect(
      expiredCard.getByLabelText(
        "Prior successful DEMO transaction (for duplicate test)",
      ),
    ).toBeTruthy();
    expect(
      pendingCard.queryByLabelText(
        "Prior successful DEMO transaction (for duplicate test)",
      ),
    ).toBeNull();

    fireEvent.change(expiredScenario, {
      target: { value: "UNTRUSTED_EMAIL" },
    });
    expect(
      expiredCard.queryByLabelText(
        "Prior successful DEMO transaction (for duplicate test)",
      ),
    ).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });
});
