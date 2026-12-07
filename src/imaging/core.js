/* Node convenience aggregate; browsers load modules individually via manifest. */
module.exports={...require('../io/compression.js'),...require('../reports/xlsx.js'),...require('./geometry.js'),...require('./nifti.js'),...require('../io/matching.js'),...require('../labels/files.js')};
