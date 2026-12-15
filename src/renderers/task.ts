import { Component, MarkdownRenderer } from "obsidian";
import { mediumDateTime } from "../dates";
import { taskBox } from "../dom";
import { parseIsoDate } from "../fence";
import { taskBellSvg, taskCalendarSvg } from "../icons";
import { TaskCommentMeta } from "../portable";
import { BlockRenderer } from "./types";

const PRIORITY_LABELS: Record<string, string> = {
    low: "Low",
    medium: "Medium",
    high: "High",
    urgent: "Urgent",
};

/**
 * Renders `bn:task` fenced blocks (multiline timed tasks) matching `MarkdownToHTML.swift` lines 2613-2631.
 */
export const task: BlockRenderer = async (el, fields, { app, sourcePath, component }) => {
    const checked = fields.bool("checked") === true;
    const indent = Math.max(0, Math.min(8, fields.int("indent") ?? 0));
    const text = fields.str("text") ?? "";

    const row = el.createDiv({ cls: checked ? "task done" : "task" });
    if (indent > 0) {
        row.setCssProps({ "margin-left": `${indent * 20}px` });
    }
    taskBox(row, checked);

    const body = row.createDiv({ cls: "task-text" });
    if (text) {
        const owner = component ?? new Component();
        try {
            await MarkdownRenderer.render(app, text, body, sourcePath, owner);
        } catch {
            body.setText(text);
        }
    }

    appendTaskMetadata(
        body,
        {
            dueAt: fields.str("dueAt") ?? undefined,
            remindAt: fields.str("remindAt") ?? undefined,
            priority: (fields.str("priority") as TaskCommentMeta["priority"]) ?? undefined,
            isDue: fields.bool("isDue") ?? undefined,
        },
        checked,
        true
    );
};

/**
 * Appends Bloomnote task due-date, reminder, and priority chips.
 * Used by both `bn:task` fenced blocks and Reading View `<!-- bn:task ... -->` post-processing.
 */
export function appendTaskMetadata(
    parent: HTMLElement,
    meta: TaskCommentMeta,
    checked: boolean,
    insideContainer: boolean
): void {
    const due = meta.dueAt ? parseIsoDate(meta.dueAt) : null;
    const remind = meta.remindAt ? parseIsoDate(meta.remindAt) : null;
    const priority = meta.priority && meta.priority !== "none" ? meta.priority : null;

    const showDue = !checked && due !== null;
    const showRemind = !checked && remind !== null;
    if (!showDue && !showRemind && !priority) return;

    if (insideContainer) {
        if (showDue && due) {
            const overdue = meta.isDue === true || due.getTime() < Date.now();
            const line = parent.createDiv({ cls: overdue ? "task-date overdue" : "task-date" });
            line.appendChild(taskCalendarSvg());
            const span = line.createSpan();
            span.createEl("time", { attr: { datetime: due.toISOString() }, text: mediumDateTime(due) });
            if (overdue) span.appendText(" Overdue");
        }
        if (showRemind && remind) {
            const line = parent.createDiv({ cls: "task-date" });
            line.appendChild(taskBellSvg());
            const span = line.createSpan();
            span.createEl("time", { attr: { datetime: remind.toISOString() }, text: mediumDateTime(remind) });
        }
        if (priority && PRIORITY_LABELS[priority]) {
            const row = parent.createDiv({ cls: "task-date" });
            row.createSpan({
                cls: `bn-task-priority priority-${priority}`,
                text: PRIORITY_LABELS[priority],
            });
        }
        return;
    }

    // Compact metadata row for native Obsidian `- [ ]` task `<li>` elements
    const wrap = parent.createDiv({ cls: "bn-task-meta" });
    if (showDue && due) {
        const overdue = meta.isDue === true || due.getTime() < Date.now();
        const chip = wrap.createSpan({ cls: overdue ? "bn-task-chip overdue" : "bn-task-chip" });
        chip.appendChild(taskCalendarSvg());
        chip.createEl("time", { attr: { datetime: due.toISOString() }, text: mediumDateTime(due) });
        if (overdue) chip.appendText(" Overdue");
    }
    if (showRemind && remind) {
        const chip = wrap.createSpan({ cls: "bn-task-chip" });
        chip.appendChild(taskBellSvg());
        chip.createEl("time", { attr: { datetime: remind.toISOString() }, text: mediumDateTime(remind) });
    }
    if (priority && PRIORITY_LABELS[priority]) {
        wrap.createSpan({
            cls: `bn-task-priority priority-${priority}`,
            text: PRIORITY_LABELS[priority],
        });
    }
}
