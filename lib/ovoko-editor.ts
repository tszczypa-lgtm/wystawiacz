import type {accountContext} from "./account-api";
import {loadOvokoConnection,ovokoConnectionKey} from "./ovoko-connection";
import type {OvokoPublishEnv} from "./ovoko-publish";
import {OvokoError} from "./ovoko-read";
import {ovokoWriteClient,ovokoWriteDigest,OvokoRemoteError} from "./ovoko-write-client";

export async function ovokoEditorTarget(env:OvokoPublishEnv,context:Awaited<ReturnType<typeof accountContext>>,input:Record<string,unknown>){
 if(Object.keys(input).some(key=>key!=="partId")||typeof input.partId!=="string"||!/^[1-9]\d{0,11}$/.test(input.partId))throw new OvokoError(400,"Nieprawidlowe ID czesci Ovoko.");
 const credentials=await loadOvokoConnection(context,await ovokoConnectionKey(env));
 const response=await ovokoWriteClient(credentials)(`/get/part/${input.partId}`).catch(error=>{if(error instanceof OvokoRemoteError&&error.providerCode==="R404")throw new OvokoError(404,"Nie znaleziono tej czesci na polaczonym koncie Ovoko.");throw error;});
 const rows=Array.isArray(response.list)?response.list.flat(1):[];
 if(rows.length!==1||!rows[0]||String(rows[0].id)!==input.partId)throw new OvokoError(404,"Nie potwierdzono tej czesci na polaczonym koncie Ovoko.");
 return {partId:input.partId,accountKey:await ovokoWriteDigest(`${context.user.id}:${credentials.username.trim().toLowerCase()}`)};
}
