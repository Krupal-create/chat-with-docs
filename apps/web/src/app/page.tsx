import { ApiStatus } from "@/components/api-status";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-6">
      <h1 className="text-4xl font-semibold tracking-tight">
        Chat with your documents
      </h1>
      <p className="mt-4 text-lg text-stone-600">
        Upload your files, ask a question, and see where each answer came from.
      </p>
      <ApiStatus />
    </main>
  );
}
