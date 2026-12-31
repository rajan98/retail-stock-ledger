import { getAuth } from "@/core/auth/provider";

/** Auth HTTP endpoints. The provider serves only the ones the app allows and answers 404 for the rest. */
const handle = (request: Request): Promise<Response> => getAuth().handler(request);

export { handle as GET, handle as POST };
