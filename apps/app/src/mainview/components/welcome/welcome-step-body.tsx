import type { WelcomeFlow } from "./use-welcome-flow";

import { AiStep } from "./steps/ai-step";
import { ConnectStep } from "./steps/connect-step";
import { HotkeyStep } from "./steps/hotkey-step";
import { ReadyStep } from "./steps/ready-step";
import { WelcomeStep } from "./steps/welcome-step";

interface WelcomeStepBodyProps {
  flow: WelcomeFlow;
}

export function WelcomeStepBody({ flow }: WelcomeStepBodyProps) {
  switch (flow.step) {
    case "welcome": {
      return <WelcomeStep />;
    }
    case "hotkey": {
      return <HotkeyStep />;
    }
    case "connect": {
      return (
        <ConnectStep
          connection={flow.connection}
          onConnected={flow.handleConnected}
        />
      );
    }
    case "ai": {
      return <AiStep form={flow.ai} />;
    }
    case "ready": {
      return (
        <ReadyStep
          aiReady={flow.aiReady}
          busy={flow.finishState.status === "finishing"}
          connection={flow.connection}
          loginItem={flow.loginItem}
          onTry={flow.handleTryPrompt}
        />
      );
    }
    default: {
      return null;
    }
  }
}
