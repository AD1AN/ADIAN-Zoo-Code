import type { ClineMessage } from "@roo-code/types"

import { taskMetadata } from "../taskMetadata"

// Only the package mock is needed: getTaskDirectoryPath is a pure path join, so the
// real implementation keeps these assertions honest about what reaches the totals.
vi.mock("get-folder-size", () => ({ default: { loose: vi.fn().mockResolvedValue(0) } }))

const buildOptions = (messages: ClineMessage[]) => ({
	messages,
	taskId: "aux-cost-task",
	taskNumber: 1,
	globalStoragePath: "/storage",
	workspace: "/workspace",
})

describe("taskMetadata auxiliary request cost", () => {
	it("keeps auxiliary request cost in the recomputed history totals", async () => {
		const messages: ClineMessage[] = [
			{ ts: 0, type: "say", say: "text", text: "Simple hello test" },
			{ ts: 1, type: "say", say: "api_req_started", text: '{"tokensIn":100,"tokensOut":50,"cost":0.01}' },
			{
				ts: 2,
				type: "say",
				say: "api_req_aux_cost",
				partial: false,
				auxCost: { cost: 0.00416193, kind: "task_title", tokensIn: 83, tokensOut: 169 },
			},
			{ ts: 3, type: "say", say: "api_req_finished", text: '{"cost":0.01}' },
		]

		const { historyItem, tokenUsage } = await taskMetadata(buildOptions(messages))

		expect(tokenUsage.totalCost).toBeCloseTo(0.01416193)
		expect(tokenUsage.totalTokensIn).toBe(183)
		expect(tokenUsage.totalTokensOut).toBe(219)
		// The cost is not part of the conversation, so context stays on the real request.
		expect(tokenUsage.contextTokens).toBe(150)

		expect(historyItem.totalCost).toBeCloseTo(0.01416193)
		expect(historyItem.tokensIn).toBe(183)
		expect(historyItem.tokensOut).toBe(219)
	})

	it("ignores auxiliary cost rows that carry no cost data", async () => {
		const messages: ClineMessage[] = [
			{ ts: 0, type: "say", say: "text", text: "Simple hello test" },
			{ ts: 1, type: "say", say: "api_req_started", text: '{"tokensIn":100,"tokensOut":50,"cost":0.01}' },
			{ ts: 2, type: "say", say: "api_req_aux_cost", partial: false },
		]

		const { historyItem } = await taskMetadata(buildOptions(messages))

		expect(historyItem.totalCost).toBeCloseTo(0.01)
		expect(historyItem.tokensIn).toBe(100)
		expect(historyItem.tokensOut).toBe(50)
	})

	it("counts an auxiliary cost that arrives after the last conversation request", async () => {
		const messages: ClineMessage[] = [
			{ ts: 0, type: "say", say: "text", text: "Simple hello test" },
			{ ts: 1, type: "say", say: "api_req_started", text: '{"tokensIn":100,"tokensOut":50,"cost":0.01}' },
			{ ts: 2, type: "say", say: "api_req_finished", text: '{"cost":0.01}' },
			{
				ts: 3,
				type: "say",
				say: "api_req_aux_cost",
				partial: false,
				auxCost: { cost: 0.002, kind: "prompt_enhancement", tokensIn: 10, tokensOut: 20 },
			},
		]

		const { historyItem, tokenUsage } = await taskMetadata(buildOptions(messages))

		expect(historyItem.totalCost).toBeCloseTo(0.012)
		expect(tokenUsage.contextTokens).toBe(150)
		// The ordering timestamp still comes from the last real task event.
		expect(historyItem.ts).toBe(3)
	})
})
