import { Injectable } from '@nestjs/common';
import type {
  InputGuardrail,
  MCPServer,
  OutputGuardrail,
  Tool,
} from '@openai/agents-core';
import {
  filesystem,
  shell,
  skills,
  type Capability,
} from '@openai/agents-core/sandbox';
import { localDirLazySkillSource } from '@openai/agents-core/sandbox/local';

export interface AgentCapabilityProfile {
  enableFilesystem?: boolean;
  enableShell?: boolean;
  skillDirectories?: readonly string[];
  tools?: Tool<unknown>[];
  mcpServers?: MCPServer[];
  enableSecretLeakGuardrail?: boolean;
  customInputGuardrails?: InputGuardrail[];
  customOutputGuardrails?: OutputGuardrail[];
}

export interface AssembledCapabilities {
  capabilities: Capability[];
  tools: Tool<unknown>[];
  mcpServers: MCPServer[];
  inputGuardrails: InputGuardrail[];
  outputGuardrails: OutputGuardrail[];
}

const SECRET_LEAK_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bDEEPSEEK_API_KEY\s*[:=]\s*\S+/i,
  /\bDATABASE_URL\s*[:=]\s*postgres(?:ql)?:\/\/\S+/i,
];

export function createSecretLeakOutputGuardrail(): OutputGuardrail {
  return {
    name: 'secret-leak-guardrail',
    async execute({ agentOutput }) {
      const text =
        typeof agentOutput === 'string' ? agentOutput : JSON.stringify(agentOutput ?? '');
      const matched = SECRET_LEAK_PATTERNS.some((pattern) => pattern.test(text));
      return {
        tripwireTriggered: matched,
        outputInfo: matched
          ? { reason: 'Detected potential credential/secret pattern in agent output' }
          : { ok: true },
      };
    },
  };
}

@Injectable()
export class NativeCapabilityAssembler {
  assemble(profile: AgentCapabilityProfile): AssembledCapabilities {
    const capabilities: Capability[] = [];

    if (profile.enableFilesystem) {
      capabilities.push(filesystem());
    }
    if (profile.enableShell) {
      capabilities.push(shell());
    }
    for (const dirPath of profile.skillDirectories ?? []) {
      const trimmed = dirPath.trim();
      if (!trimmed) continue;
      capabilities.push(
        skills({
          lazyFrom: localDirLazySkillSource({ src: trimmed }),
        }),
      );
    }

    const outputGuardrails: OutputGuardrail[] = [
      ...(profile.enableSecretLeakGuardrail === false
        ? []
        : [createSecretLeakOutputGuardrail()]),
      ...(profile.customOutputGuardrails ?? []),
    ];

    return {
      capabilities,
      tools: [...(profile.tools ?? [])],
      mcpServers: [...(profile.mcpServers ?? [])],
      inputGuardrails: [...(profile.customInputGuardrails ?? [])],
      outputGuardrails,
    };
  }

  async withConnectedMcpServers<T>(
    servers: readonly MCPServer[],
    fn: (connected: readonly MCPServer[]) => Promise<T>,
  ): Promise<T> {
    const connected: MCPServer[] = [];
    try {
      for (const server of servers) {
        await server.connect();
        connected.push(server);
      }
      return await fn(connected);
    } finally {
      await Promise.allSettled(connected.map((server) => server.close()));
    }
  }
}
