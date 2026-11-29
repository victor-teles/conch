import type { LanguageModel } from "@conch/agent";

type ModelV3 = Extract<LanguageModel, { specificationVersion: "v3" }>;
type StreamResult = Awaited<ReturnType<ModelV3["doStream"]>>;
type StreamPart =
  StreamResult["stream"] extends ReadableStream<infer Part> ? Part : never;

export interface ScriptedModel {
  model: ModelV3;
  streamCalls(): number;
  generateCalls(): number;
}

const usage = {
  inputTokens: {
    cacheRead: undefined,
    cacheWrite: undefined,
    noCache: 1,
    total: 1,
  },
  outputTokens: { reasoning: undefined, text: 1, total: 1 },
};

const streamOf = (text: string): ReadableStream<StreamPart> =>
  new ReadableStream<StreamPart>({
    start(controller) {
      controller.enqueue({ id: "t", type: "text-start" });
      controller.enqueue({ delta: text, id: "t", type: "text-delta" });
      controller.enqueue({ id: "t", type: "text-end" });
      controller.enqueue({
        finishReason: { raw: undefined, unified: "stop" },
        type: "finish",
        usage,
      });
      controller.close();
    },
  });

// Replies with each scripted SQL in turn (the last one repeats) and refuses
// the present call, which the eval never needs.
export const scriptedModel = (replies: readonly string[]): ScriptedModel => {
  let streams = 0;
  let generates = 0;
  const model: ModelV3 = {
    doGenerate: () => {
      generates += 1;
      return Promise.reject(new Error("The eval never presents a card."));
    },
    doStream: () => {
      const reply = replies[Math.min(streams, replies.length - 1)] ?? "";
      streams += 1;
      return Promise.resolve({ stream: streamOf(reply) });
    },
    modelId: "gold",
    provider: "self-test",
    specificationVersion: "v3",
    supportedUrls: {},
  };
  return {
    generateCalls: () => generates,
    model,
    streamCalls: () => streams,
  };
};
