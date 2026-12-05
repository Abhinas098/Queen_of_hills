const { body, param, validationResult } = require('express-validator');


const validateCreateArea = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Area name is required')
    .isLength({ max: 100 })
    .withMessage('Area name must be at most 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description must be at most 500 characters'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        success: false,
        errors: errors.array() 
      });
    }
    next();
  }
];


const validateUpdateArea = [
  param('id')
    .isMongoId()
    .withMessage('Invalid area id'),
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Area name cannot be empty')
    .isLength({ max: 100 })
    .withMessage('Area name must be at most 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description must be at most 500 characters'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        success: false,
        errors: errors.array() 
      });
    }
    next();
  }
];

module.exports = { validateCreateArea, validateUpdateArea };
