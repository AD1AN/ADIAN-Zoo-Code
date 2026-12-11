import * as fsReal from "fs"
import * as os from "os"
import * as path from "path"

import type { AuxiliaryRequestCost, ClineMessage, HistoryItem } from "@roo-code/types"

import type { CompletionUsage } from "../../../api"
import { readTaskMessages, saveTaskMessages } from "../../task-persistence/taskMessages"
import { ClineProvider } from "../ClineProvider"

const taskId = "task-aux-cost"

const historyItem = {
	id: taskId,
	number: 3,
	ts: 1_000,
	task: "Original task",
	tokensIn: 0,
	tokensOut: 0,
	totalCost: 0,
	status: "completed",
	workspace: "/workspace",
} satisfies HistoryItem

const usage: CompletionUsage = {
	inputTokens: 83,
	outputTokens: 169,
	reasoningTokens: 161,
	totalCost: 0.00416193,
}

const auxCost: AuxiliaryRequestCost = {
	cost: 0.00416193,
	kind: "task_title",
	tokensIn: 83,
	tokensOut: 169,
}

function makeProvider(overrides: {
	liveTask?: { recordAuxiliaryCost: (cost: AuxiliaryRequestCost) => void }
	historyItem?: HistoryItem | undefined
	globalStoragePath?: string
} = {}) {
	const updateTaskHistory = vi.fn(async (item: HistoryItem) => [item])
	const log = vi.fn()
	const provider = {
		taskRegistry: { getById: vi.fn(() => overrides.liveTask) },
		taskHistoryStore: { get: vi.fn(() => overrides.historyItem) },
		contextProxy: {
			globalStorageUri: { fsPath: overrides.globalStoragePath ?? path.join(os.tmpdir(), "unused-storage") },
		},
		cwd: "/fallback-workspace",
		log,
		updateTaskHistory,
	} as unknown as ClineProvider

	return { provider, updateTaskHistory, log }
}

/** Baseline persisted messages: the task prompt and one finished API request worth $0.01. */
function baselineMessages(): ClineMessage[] {
	return [
		{ ts: 1, type: "say", say: "text", text: "Original task" },
		{
			ts: 2,
			type: "say",
			say: "api_req_started",
			text: JSON.stringify({ tokensIn: 100, tokensOut: 50, cacheWrites: 0, cacheReads: 0, cost: 0.01 }),
		},
	]
}

const tempDirs: string[] = []

function makeStoragePath(): string {
	const dir = fsReal.mkdtempSync(path.join(os.tmpdir(), "aux-cost-spec-"))
	tempDirs.push(dir)
	return dir
}

afterAll(() => {
	for (const dir of tempDirs) {
		fsReal.rmSync(dir, { recursive: true, force: true })
	}
})

describe("ClineProvider.recordAuxiliaryRequestCost", () => {
	it("hands the cost to a live task and never touches persistence", async () => {
		const liveTask = { recordAuxiliaryCost: vi.fn() }
		const { provider, updateTaskHistory } = makeProvider({ liveTask })

		await ClineProvider.prototype.recordAuxiliaryRequestCost.call(provider, taskId, usage, "task_title")

		expect(liveTask.recordAuxiliaryCost).toHaveBeenCalledWith(auxCost)
		expect(provider.taskHistoryStore.get).not.toHaveBeenCalled()
		expect(updateTaskHistory).not.toHaveBeenCalled()
	})

	it("records nothing when the provider reported neither cost nor tokens", async () => {
		const liveTask = { recordAuxiliaryCost: vi.fn() }
		const { provider, updateTaskHistory } = makeProvider({ liveTask })

		await ClineProvider.prototype.recordAuxiliaryRequestCost.call(
			provider,
			taskId,
			{ inputTokens: 0, outputTokens: 0 },
			"task_title",
		)

		expect(liveTask.recordAuxiliaryCost).not.toHaveBeenCalled()
		expect(updateTaskHistory).not.toHaveBeenCalled()
	})

	it("records nothing for a task that no longer has a history item", async () => {
		const { provider, updateTaskHistory, log } = makeProvider({ historyItem: undefined })

		await ClineProvider.prototype.recordAuxiliaryRequestCost.call(provider, taskId, usage, "task_title")

		expect(updateTaskHistory).not.toHaveBeenCalled()
		expect(log).not.toHaveBeenCalled()
	})

	it("persists a silent cost row and rebuilds the history total for a non-live task", async () => {
		const globalStoragePath = makeStoragePath()
		await saveTaskMessages({ messages: baselineMessages(), taskId, globalStoragePath })

		const { provider, updateTaskHistory, log } = makeProvider({ historyItem, globalStoragePath })

		await ClineProvider.prototype.recordAuxiliaryRequestCost.call(provider, taskId, usage, "task_title")

		const saved = await readTaskMessages({ taskId, globalStoragePath })
		expect(saved).toHaveLength(3)
		expect(saved[2]).toMatchObject({
			type: "say",
			say: "api_req_aux_cost",
			auxCost,
			partial: false,
		})

		expect(updateTaskHistory).toHaveBeenCalledTimes(1)
		const updated = updateTaskHistory.mock.calls[0]![0]
		expect(updated).toMatchObject({
			id: taskId,
			number: 3,
			workspace: "/workspace",
			// The cost is not a task event: ordering and status stay unchanged.
			ts: historyItem.ts,
			status: "completed",
			tokensIn: 183,
			tokensOut: 219,
		})
		expect(updated.totalCost).toBeCloseTo(0.01 + 0.00416193, 10)
		expect(log).not.toHaveBeenCalled()
	})

	it("falls back to the provider workspace and keeps the stored lineage", async () => {
		const globalStoragePath = makeStoragePath()
		await saveTaskMessages({ messages: baselineMessages(), taskId, globalStoragePath })

		const childItem: HistoryItem = {
			...historyItem,
			workspace: undefined,
			rootTaskId: "root-task",
			parentTaskId: "parent-task",
			mode: "code",
			apiConfigName: "profile-a",
		}

		const { provider, updateTaskHistory } = makeProvider({ historyItem: childItem, globalStoragePath })

		await ClineProvider.prototype.recordAuxiliaryRequestCost.call(provider, taskId, usage, "prompt_enhancement")

		const updated = updateTaskHistory.mock.calls[0]![0]
		expect(updated).toMatchObject({
			workspace: "/fallback-workspace",
			rootTaskId: "root-task",
			parentTaskId: "parent-task",
			mode: "code",
			apiConfigName: "profile-a",
		})
		expect(updated.totalCost).toBeCloseTo(0.01 + 0.00416193, 10)
	})

	it("stays silent when the task has no persisted messages", async () => {
		const globalStoragePath = makeStoragePath()
		const { provider, updateTaskHistory, log } = makeProvider({ historyItem, globalStoragePath })

		await ClineProvider.prototype.recordAuxiliaryRequestCost.call(provider, taskId, usage, "task_title")

		expect(updateTaskHistory).not.toHaveBeenCalled()
		expect(log).not.toHaveBeenCalled()
	})

	it("logs an unreadable message file instead of failing the request", async () => {
		const globalStoragePath = makeStoragePath()
		const taskDir = path.join(globalStoragePath, "tasks", taskId)
		fsReal.mkdirSync(taskDir, { recursive: true })
		fsReal.writeFileSync(path.join(taskDir, "ui_messages.json"), "{ not json", "utf8")

		const { provider, updateTaskHistory, log } = makeProvider({ historyItem, globalStoragePath })

		await expect(
			ClineProvider.prototype.recordAuxiliaryRequestCost.call(provider, taskId, usage, "task_title"),
		).resolves.toBeUndefined()

		expect(updateTaskHistory).not.toHaveBeenCalled()
		expect(log).toHaveBeenCalledWith(expect.stringContaining(`Failed to read messages while recording auxiliary cost`))
	})
})
