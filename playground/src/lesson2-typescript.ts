// Lesson 2 — TypeScript basics, using a to-do model.
// Run:        npm run lesson2
// Type-check: npm run typecheck

// ─── 1. Basic types & inference ──────────────────────────────────────────────
// You CAN annotate a variable's type...
const appName: string = "Todo Playground";
// ...but usually you let TypeScript INFER it from the value.
let count = 0; // inferred as number
count = count + 1;
// count = "one";   // ❌ Error: Type 'string' is not assignable to type 'number'.

const isDone: boolean = false;
const tags: string[] = ["home", "urgent"]; // an array of strings

// ─── 2. Union of literal types ───────────────────────────────────────────────
// A variable that can only be one of these three exact strings.
type Priority = "low" | "medium" | "high";

// ─── 3. Interface: the shape of an object ────────────────────────────────────
interface Todo {
  id: number;
  title: string;
  done: boolean;
  priority: Priority;
  dueDate?: Date; // "?" = optional: may be missing (type is Date | undefined)
}

const todos: Todo[] = [
  { id: 1, title: "Learn Docker", done: true, priority: "high" },
  { id: 2, title: "Learn TypeScript", done: false, priority: "high" },
  { id: 3, title: "Buy coffee", done: false, priority: "low", dueDate: new Date("2026-12-31") },
];
// { id: 4, title: "x", done: false, priority: "urgent" }  // ❌ "urgent" is not a Priority
// { id: 4, title: "x" }                                    // ❌ missing done, priority

// ─── 4. Type alias vs interface ──────────────────────────────────────────────
// `type` can name ANY type (unions, primitives, objects).
// `interface` is only for object shapes. For objects, either works;
// convention: interface for object shapes, type for unions & everything else.
type NewTodo = Omit<Todo, "id">; // utility type: Todo without the "id" field

// ─── 5. Functions: typed parameters and return type ──────────────────────────
function createTodo(input: NewTodo, nextId: number): Todo {
  return { id: nextId, ...input }; // "..." spreads input's fields into the new object
}

// Arrow function version. Return type is inferred as Todo[] here.
const pendingTodos = (list: Todo[]) => list.filter((t) => !t.done);

// ─── 6. Narrowing: handling "maybe undefined" safely ─────────────────────────
function findTodo(list: Todo[], id: number): Todo | undefined {
  return list.find((t) => t.id === id); // find() returns undefined if nothing matches
}

function describe(todo: Todo): string {
  // todo.dueDate.toISOString()   // ❌ Error: 'todo.dueDate' is possibly 'undefined'.
  if (todo.dueDate) {
    // Inside this if, TypeScript KNOWS dueDate is a Date ("narrowed").
    return `${todo.title} (due ${todo.dueDate.toISOString().slice(0, 10)})`;
  }
  return todo.title;
}

// ─── 7. Worked example: filter by priority and done-ness ─────────────────────
function filterTodos(list: Todo[], priority: Priority, done: boolean): Todo[] {
  return list.filter((t) => t.priority === priority && t.done === done);
}

// ─── Run it ──────────────────────────────────────────────────────────────────
const added = createTodo({ title: "Learn Express", done: false, priority: "medium" }, 4);
todos.push(added);

console.log(appName, "| count:", count, "| isDone:", isDone, "| tags:", tags);
console.log("Pending:", pendingTodos(todos).map((t) => t.title));
console.log("High & not done:", filterTodos(todos, "high", false).map((t) => t.title));

const found = findTodo(todos, 3);
console.log(found ? describe(found) : "Not found"); // must handle undefined
console.log(findTodo(todos, 99) ?? "Todo 99 not found"); // ?? = "use right side if left is null/undefined"
