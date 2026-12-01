import { useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CodeBlock } from "@/components/code-block"
import { Github } from "lucide-react"
import { Button } from "@/components/ui/button"

const examples = {
  counter: {
    title: "Basic Counter",
    description: "Props and state tracking: the counter's prop is passed to useLog and its state is reported with trackState.",
    code: `import { useEffect, useState } from 'react'
import { ReactLogProvider, useLog } from '@oxog/reactlog'

function Counter({ initialValue = 0 }: { initialValue?: number }) {
  const { trackState } = useLog('Counter', { props: { initialValue } })
  const [count, setCount] = useState(initialValue)

  useEffect(() => trackState(0, count), [trackState, count])

  return (
    <div className="counter">
      <span>{count}</span>
      <button onClick={() => setCount((c) => c + 1)}>+</button>
      <button onClick={() => setCount((c) => c - 1)}>-</button>
    </div>
  )
}

export function App() {
  return (
    <ReactLogProvider>
      <Counter initialValue={0} />
    </ReactLogProvider>
  )
}`,
    scenario: "Mount, then click + once",
    output: [
      { type: "mount", text: "⬆️ MOUNT Counter | 1 props", time: "12:00:00.000" },
      { type: "state", text: "📊 STATE Counter [0] undefined → 0", time: "12:00:00.004" },
      { type: "update", text: "🔃 UPDATE Counter (state, render #2)", time: "12:00:01.234" },
      { type: "state", text: "📊 STATE Counter [0] 0 → 1", time: "12:00:01.235" },
    ],
  },
  todo: {
    title: "Todo List",
    description: "A list component with array state, and child items wrapped with withLog so their props are logged.",
    code: `import { useEffect, useState } from 'react'
import { ReactLogProvider, useLog, withLog } from '@oxog/reactlog'

interface Todo {
  id: number
  text: string
}

function TodoItem({ todo }: { todo: Todo }) {
  return <li>{todo.text}</li>
}

const LoggedTodoItem = withLog(TodoItem)

function TodoList() {
  const { trackState } = useLog('TodoList')
  const [todos, setTodos] = useState<Todo[]>([])

  useEffect(() => trackState(0, todos), [trackState, todos])

  const addTodo = () =>
    setTodos((prev) => [...prev, { id: prev.length + 1, text: \`Task \${prev.length + 1}\` }])

  return (
    <div>
      <button onClick={addTodo}>Add</button>
      <ul>
        {todos.map((todo) => (
          <LoggedTodoItem key={todo.id} todo={todo} />
        ))}
      </ul>
    </div>
  )
}

export function App() {
  return (
    <ReactLogProvider>
      <TodoList />
    </ReactLogProvider>
  )
}`,
    scenario: "Mount, then click Add once",
    output: [
      { type: "mount", text: "⬆️ MOUNT TodoList", time: "12:00:00.000" },
      { type: "state", text: "📊 STATE TodoList [0] undefined → []", time: "12:00:00.003" },
      { type: "mount", text: "⬆️ MOUNT TodoItem | 1 props", time: "12:00:01.456" },
      { type: "update", text: "🔃 UPDATE TodoList (state, render #2)", time: "12:00:01.458" },
      { type: "state", text: '📊 STATE TodoList [0] [] → [{ id: 1, text: "Task 1" }]', time: "12:00:01.458" },
    ],
  },
  async: {
    title: "Async Data Fetching",
    description: "A data-loading effect reported to the effect tracker with kernel.emit, and the result reported as state.",
    code: `import { useEffect, useRef, useState } from 'react'
import { ReactLogProvider, useLog, useLogContext } from '@oxog/reactlog'

interface User {
  name: string
}

function UserProfile({ userId }: { userId: number }) {
  const { componentId, trackState } = useLog('UserProfile', { props: { userId } })
  const kernel = useLogContext()
  const [user, setUser] = useState<User | null>(null)
  const prevUserId = useRef<number | null>(null)

  useEffect(() => trackState(0, user), [trackState, user])

  useEffect(() => {
    const changed = prevUserId.current !== null && prevUserId.current !== userId
    prevUserId.current = userId
    kernel.emit({
      type: 'effect-run',
      componentId,
      componentName: 'UserProfile',
      timestamp: Date.now(),
      effectIndex: 0,
      dependencies: [userId],
      dependenciesChanged: changed ? [0] : [],
    })

    let cancelled = false
    fetch(\`/api/users/\${userId}\`)
      .then((res) => res.json() as Promise<User>)
      .then((data) => {
        if (!cancelled) setUser(data)
      })
    return () => {
      cancelled = true
    }
  }, [kernel, componentId, userId])

  return <div>{user ? user.name : 'Loading...'}</div>
}

export function App() {
  return (
    <ReactLogProvider>
      <UserProfile userId={123} />
    </ReactLogProvider>
  )
}`,
    scenario: "Mount; the request resolves with { name: \"Ada\" }",
    output: [
      { type: "mount", text: "⬆️ MOUNT UserProfile | 1 props", time: "12:00:00.000" },
      { type: "state", text: "📊 STATE UserProfile [0] undefined → null", time: "12:00:00.004" },
      { type: "effect", text: "🔄 EFFECT RUN UserProfile [0] (mount)", time: "12:00:00.004" },
      { type: "update", text: "🔃 UPDATE UserProfile (state, render #2)", time: "12:00:00.212" },
      { type: "state", text: '📊 STATE UserProfile [0] null → { name: "Ada" }', time: "12:00:00.213" },
    ],
  },
}

export function ExamplesPage() {
  const [activeTab, setActiveTab] = useState("counter")

  const getConsoleClass = (type: string) => {
    const classes: Record<string, string> = {
      mount: "console-mount",
      unmount: "console-unmount",
      update: "console-update",
      props: "console-props",
      state: "console-state",
      effect: "console-effect",
    }
    return classes[type] || ""
  }

  return (
    <div className="min-h-screen pt-24 pb-16 px-4">
      <div className="container mx-auto max-w-6xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-4">Examples</h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Each example shows the code and the console output it produces
            with the default console output plugin.
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-3 mb-8">
            <TabsTrigger value="counter">Counter</TabsTrigger>
            <TabsTrigger value="todo">Todo List</TabsTrigger>
            <TabsTrigger value="async">Async Data</TabsTrigger>
          </TabsList>

          {Object.entries(examples).map(([key, example]) => (
            <TabsContent key={key} value={key}>
              <div className="grid lg:grid-cols-2 gap-8">
                <div>
                  <h3 className="text-xl font-semibold mb-2">{example.title}</h3>
                  <p className="text-muted-foreground mb-4">
                    {example.description}
                  </p>
                  <CodeBlock code={example.code} language="tsx" />
                </div>

                <div>
                  <h3 className="text-xl font-semibold mb-2">Console Output</h3>
                  <p className="text-muted-foreground mb-4">
                    {example.scenario}. Rendered without StrictMode, which
                    runs effects twice on mount in development.
                  </p>

                  <div className="code-block p-4 font-mono text-sm leading-relaxed">
                    {example.output.map((line, index) => (
                      <div key={index} className={getConsoleClass(line.type)}>
                        {line.text}
                        {line.time && (
                          <span className="console-time ml-2">{line.time}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>

        <div className="mt-12 text-center">
          <Button asChild>
            <a
              href="https://github.com/ersinkoc/ReactLog"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Github className="w-4 h-4 mr-2" />
              View the Source on GitHub
            </a>
          </Button>
        </div>
      </div>
    </div>
  )
}
