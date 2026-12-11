// cd webview-ui && npx vitest run src/utils/__tests__/chatBatchingPredicates.auxCost.spec.ts
import { isBoundary, isIgnorableBetweenTargets } from "../chatBatchingPredicates"

describe("auxiliary cost messages in chat batching", () => {
	const auxCost = { type: "say", say: "api_req_aux_cost" }

	it.each([
		["auxiliary cost", auxCost],
		["api request", { type: "say", say: "api_req_started" }],
		["blank text", { type: "say", say: "text", text: "   " }],
	])("skips %s so a tool batch is not split", (_label, message) => {
		expect(isIgnorableBetweenTargets(message)).toBe(true)
	})

	it.each([["auxiliary cost", auxCost]])("does not stop a batch at %s", (_label, message) => {
		expect(isBoundary(message)).toBe(false)
	})

	it.each([
		["an ask", { type: "ask", ask: "tool" }],
		["a checkpoint", { type: "say", say: "checkpoint_saved" }],
	])("keeps treating %s as a real message", (_label, message) => {
		expect(isIgnorableBetweenTargets(message)).toBe(false)
	})
})
