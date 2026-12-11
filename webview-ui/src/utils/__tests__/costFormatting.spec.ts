import { formatCostBreakdown, getCostBreakdownIfNeeded } from "../costFormatting"

const labels = { own: "Own", subtasks: "Subtasks" }

describe("formatCostBreakdown", () => {
	it("keeps four decimals for sub-cent amounts instead of rounding them away", () => {
		expect(formatCostBreakdown(0.0185, 0.0031, labels)).toBe("Own: $0.0185 + Subtasks: $0.0031")
	})

	it("keeps a two-decimal amount readable as currency", () => {
		expect(formatCostBreakdown(1, 0.05, labels)).toBe("Own: $1.00 + Subtasks: $0.05")
	})

	it("shows a zero subtotal without extra digits", () => {
		expect(formatCostBreakdown(0.25, 0, labels)).toBe("Own: $0.25 + Subtasks: $0.00")
	})
})

describe("getCostBreakdownIfNeeded", () => {
	it("returns the breakdown when the task has subtask costs", () => {
		expect(getCostBreakdownIfNeeded({ ownCost: 0.0185, childrenCost: 0.0042 }, labels)).toBe(
			"Own: $0.0185 + Subtasks: $0.0042",
		)
	})

	it.each([undefined, { ownCost: 0.5, childrenCost: 0 }])(
		"returns undefined when there are no subtask costs (%j)",
		(costs) => {
			expect(getCostBreakdownIfNeeded(costs, labels)).toBeUndefined()
		},
	)
})
