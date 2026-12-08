import { parseDateInput, toDateInputValue } from "./date.js";

export function advanceDue(key, frequency, anchor) {
  const date = parseDateInput(key);
  if (!date) throw Error("Invalid schedule date");
  if (frequency === "weekly") date.setDate(date.getDate() + 7);
  else if (frequency === "monthly" || frequency === "yearly") {
    date.setMonth(date.getMonth() + (frequency === "monthly" ? 1 : 12), 1);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(anchor, last));
  } else throw Error("Unknown frequency");
  return toDateInputValue(date);
}

export function balance(opening, income, expenses) {
  return opening + income - expenses;
}

export function dueDates(schedule, today, maximum) {
  const dates = [];
  let nextDate = schedule.nextDate;
  while (schedule.active && nextDate <= today && dates.length < maximum) {
    dates.push(nextDate);
    nextDate = advanceDue(nextDate, schedule.frequency, schedule.anchor);
  }
  return { dates, nextDate, pending: schedule.active && nextDate <= today };
}

export function resumeDate(schedule, today) {
  let date = schedule.nextDate;
  while (date < today) {
    date = advanceDue(date, schedule.frequency, schedule.anchor);
  }
  return date;
}
export function resumeSchedule(item, today, restart = null) {
  if (restart === null) return { active: true, nextDate: resumeDate(item, today) };
  const date = parseDateInput(restart);
  if (!date || toDateInputValue(date) !== restart) throw Error("Invalid restart date");
  return { active: true, nextDate: restart, anchor: date.getDate() };
}

export function firstBilling(start, frequency, next, today, recorded, trial) {
  const day = parseDateInput(start).getDate();
  const suggested = advanceDue(start, frequency, day);
  return {
    suggested,
    anchor: !next || next === suggested ? day : parseDateInput(next).getDate(),
    recordFirst: !trial && !recorded && start <= today
  };
}
