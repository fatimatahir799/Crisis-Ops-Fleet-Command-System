/**
 * @typedef {Object} Ship
 * @property {string} shipId - Unique vessel identifier, e.g. "MV-1"
 * @property {string} name - Vessel name, e.g. "Aurora"
 * @property {[number, number]} position - Current position as [lat, lng]
 * @property {number} speed - Speed in knots
 * @property {number} heading - Compass heading in degrees from true north (0-360)
 * @property {string} destination - Port ID of destination, e.g. "MCT-1"
 * @property {number} fuel - Fuel remaining in tons
 * @property {string} cargo - Cargo description
 * @property {'normal'|'warning'|'critical'|'emergency'} status - Operational status
 */

/**
 * @typedef {Object} Port
 * @property {string} id - Unique port identifier, e.g. "MCT-1"
 * @property {string} name - Port name, e.g. "Muscat"
 * @property {[number, number]} position - Port location as [lat, lng]
 */

/**
 * @typedef {Object} Zone
 * @property {string} id - Unique zone identifier
 * @property {string} name - Human-readable zone name
 * @property {'exclusion'|'caution'|'anchorage'|'traffic_separation'} type - Zone classification
 * @property {Array<[number, number]>} coordinates - Polygon vertices as [lat, lng] pairs
 */

/**
 * @typedef {Object} Alert
 * @property {string} id - Unique alert identifier
 * @property {string} shipId - ID of ship that triggered the alert
 * @property {'collision'|'weather'|'fuel'|'mechanical'|'security'|'medical'} type - Alert category
 * @property {'low'|'medium'|'high'|'critical'} severity - Alert severity level
 * @property {string} message - Human-readable alert description
 * @property {number} timestamp - Unix timestamp (ms) when alert was created
 * @property {boolean} acknowledged - Whether command has acknowledged this alert
 */

/**
 * @typedef {Object} Directive
 * @property {string} id - Unique directive identifier
 * @property {string} shipId - Target ship ID
 * @property {string} issuedBy - Role or user that issued the directive
 * @property {string} content - Full text of the directive
 * @property {'pending'|'acknowledged'|'completed'|'rejected'} status - Execution status
 * @property {number} timestamp - Unix timestamp (ms) when directive was issued
 */
