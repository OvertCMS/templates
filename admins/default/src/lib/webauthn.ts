import type { BeginWebAuthnChallengeResult, User, WebAuthnAssertionPayload } from "@/api/types";
import { arrayBufferToBase64Url, base64UrlToUint8Array } from "./utils";

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.credentials)
  );
}

export async function createPasskeyCredential(
  challengeRes: BeginWebAuthnChallengeResult,
  user: User,
): Promise<{
  credentialId: string;
  clientDataJson: string;
  authenticatorData: string;
  publicKeySpki: string;
}> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn passkeys are not supported in this browser.");
  }

  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToUint8Array(challengeRes.challenge),
    rp: {
      id: challengeRes.rpId,
      name: "OvertCMS",
    },
    user: {
      id: new TextEncoder().encode(user.id),
      name: user.email,
      displayName: user.displayName || user.email,
    },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }], // ES256 (P-256) required by Core
    timeout: 60000,
    attestation: "none",
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  };

  const credential = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error("Passkey registration was cancelled.");
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  const authenticatorData = response.getAuthenticatorData?.();
  const publicKeySpki = response.getPublicKey?.();

  if (!authenticatorData || !publicKeySpki) {
    throw new Error(
      "Your browser did not expose getAuthenticatorData/getPublicKey (WebAuthn Level 2 SPKI). Please use a modern browser.",
    );
  }

  return {
    credentialId: arrayBufferToBase64Url(credential.rawId),
    clientDataJson: arrayBufferToBase64Url(response.clientDataJSON),
    authenticatorData: arrayBufferToBase64Url(authenticatorData),
    publicKeySpki: arrayBufferToBase64Url(publicKeySpki),
  };
}

export async function getPasskeyAssertion(
  challengeRes: BeginWebAuthnChallengeResult,
): Promise<WebAuthnAssertionPayload> {
  if (!isWebAuthnSupported()) {
    throw new Error("WebAuthn passkeys are not supported in this browser.");
  }

  const allowCredentials: PublicKeyCredentialDescriptor[] | undefined =
    challengeRes.allowCredentialIds && challengeRes.allowCredentialIds.length > 0
      ? challengeRes.allowCredentialIds.map((id) => ({
          type: "public-key",
          id: base64UrlToUint8Array(id),
        }))
      : undefined;

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToUint8Array(challengeRes.challenge),
    rpId: challengeRes.rpId,
    allowCredentials,
    timeout: 60000,
    userVerification: "preferred",
  };

  const credential = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error("Passkey verification was cancelled.");
  }

  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    credentialId: arrayBufferToBase64Url(credential.rawId),
    clientDataJson: arrayBufferToBase64Url(response.clientDataJSON),
    authenticatorData: arrayBufferToBase64Url(response.authenticatorData),
    signature: arrayBufferToBase64Url(response.signature),
  };
}
