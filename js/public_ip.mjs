import dns from "node:dns";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

const ipv4CompatiblePrefix = ipaddr.IPv6.parse("::");

/**
 * Checks whether an IP address is a public unicast address.
 * @param {string} address - The IP address to check.
 * @returns {boolean} Whether the address is public unicast.
 */
export const isPublicIp = (address) => {
	const normalizedAddress = isIP(address) === 6 ? new URL(`http://[${address}]`).hostname.slice(1, -1) : address;
	const ip = ipaddr.process(normalizedAddress);
	return !(ip.kind() === "ipv6" && ip.match(ipv4CompatiblePrefix, 96)) && ip.range() === "unicast";
};

/**
 * Resolves a hostname to a public unicast IP address.
 * @param {string} hostname - The hostname or IP literal to resolve.
 * @returns {Promise<string>} The validated IP address.
 */
export const resolvePublicHost = async (hostname) => {
	const host = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
	const address = host.toLowerCase() === "localhost" ? "127.0.0.1" : isIP(host) ? host : (await dns.promises.lookup(host)).address;
	if (!isPublicIp(address)) {
		const error = new Error("Forbidden: private or reserved addresses are not allowed");
		error.statusCode = 403;
		throw error;
	}
	return address;
};
