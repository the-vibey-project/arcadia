// The one Messages API call arcadia enrich makes, typed by the SDK itself, so tests can stand
// in for the network without patching the SDK.
import type Anthropic from '@anthropic-ai/sdk';

export type DraftRequest = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type DraftResponse = Anthropic.Beta.Messages.BetaMessage;

export interface MessagesClientInterface {
  create(params: DraftRequest): Promise<DraftResponse>;
  /** A free request that proves the credentials work and the model is available. */
  retrieveModel(model: string): Promise<unknown>;
}
