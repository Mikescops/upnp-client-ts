import http from 'http';
import https from 'https';

export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_BODY_BYTES = 1_000_000;

export interface RequestResult {
    statusCode: number;
    headers: http.IncomingHttpHeaders;
    body: Buffer;
}

const clientFor = (urlOrOptions: string | http.RequestOptions) => {
    if (typeof urlOrOptions === 'string') {
        return urlOrOptions.startsWith('https:') ? https : http;
    }
    return urlOrOptions.protocol === 'https:' ? https : http;
};

const collectBody = (res: http.IncomingMessage, req: http.ClientRequest): Promise<Buffer> => {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        let size = 0;

        res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                req.destroy(new Error('Response too large'));
                reject(new Error('Response too large'));
                return;
            }
            chunks.push(chunk);
        });
        res.on('end', () => {
            resolve(Buffer.concat(chunks));
        });
        res.on('error', (error) => {
            reject(error);
        });
    });
};

const withTimeout = (req: http.ClientRequest, timeoutMs: number) => {
    req.setTimeout(timeoutMs, () => {
        req.destroy(new Error('Request timed out'));
    });
};

export const fetch = async (url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<RequestResult> => {
    const result = await new Promise<RequestResult>((resolve, reject) => {
        const req = clientFor(url).get(url, (res) => {
            collectBody(res, req)
                .then((body) => {
                    resolve({
                        headers: res.headers,
                        body,
                        statusCode: res.statusCode ?? 500
                    });
                })
                .catch(reject);
        });
        withTimeout(req, timeoutMs);
        req.on('error', (error) => {
            reject(error);
        });
    });

    if (result.statusCode < 200 || result.statusCode >= 300) {
        throw new Error(`HTTP ${result.statusCode} fetching ${url}`);
    }

    return result;
};

export const doRequest = (params: {
    requestOptions: http.RequestOptions;
    bodyString: string | null;
    timeoutMs?: number;
}): Promise<RequestResult> => {
    const { requestOptions, bodyString, timeoutMs = DEFAULT_TIMEOUT_MS } = params;

    return new Promise((resolve, reject) => {
        const req = clientFor(requestOptions).request(requestOptions, (res) => {
            collectBody(res, req)
                .then((body) => {
                    resolve({
                        headers: res.headers,
                        body,
                        statusCode: res.statusCode ?? 500
                    });
                })
                .catch(reject);
        });
        withTimeout(req, timeoutMs);
        req.on('error', (error) => {
            reject(error);
        });
        if (bodyString == null) {
            req.end();
        } else {
            req.end(bodyString);
        }
    });
};
