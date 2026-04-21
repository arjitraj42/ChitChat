const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const prisma = require('../db');
const auth = require('../middleware/auth');

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = 'uploads/';
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir);
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only images are allowed'));
        }
    }
});

router.put('/profile', auth, upload.single('avatar'), async (req, res) => {
    try {
        const { name } = req.body;
        const updates = {};

        if (name) updates.name = name;
        if (req.file) {
            const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4000}`;
            updates.avatar = `${baseUrl}/uploads/${req.file.filename}`;
        }

        const user = await prisma.user.update({
            where: { id: req.user.id },
            data: updates
        });

        res.json({
            success: true,
            user: {
                id: user.id,
                _id: user.id,
                username: user.username,
                email: user.email,
                name: user.name,
                avatar: user.avatar
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
