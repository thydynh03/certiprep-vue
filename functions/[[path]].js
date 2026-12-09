export function onRequest({ request, env }) {
  return env.CERTIPREP_API.fetch(request);
}
