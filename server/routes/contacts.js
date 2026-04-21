const express = require('express');
const prisma = require('../db');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, async (req, res) => {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            include: {
                contacts: {
                    select: { username: true, id: true }
                }
            }
        });
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Mongoose used to return contacts array directly
        // Some properties map identically
        res.json(user.contacts.map(c => ({ _id: c.id, username: c.username })));
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/add', auth, async (req, res) => {
    try {
        const { username } = req.body;
        if (!username) return res.status(400).json({ error: 'Username or email is required' });

        if (username === req.user.username || username === req.user.email) {
            return res.status(400).json({ error: 'Cannot add yourself as a contact' });
        }

        const contactUser = await prisma.user.findFirst({
            where: {
                OR: [
                    { username: { equals: username, mode: 'insensitive' } },
                    { email: { equals: username, mode: 'insensitive' } }
                ]
            }
        });

        if (!contactUser) {
            return res.status(404).json({ error: 'User not found' });
        }

        const currentUser = await prisma.user.findUnique({
            where: { id: req.user.id },
            include: { contacts: true }
        });

        if (currentUser.contacts.some(c => c.id === contactUser.id)) {
            return res.status(400).json({ error: 'User already in contacts' });
        }

        await prisma.user.update({
            where: { id: req.user.id },
            data: {
                contacts: {
                    connect: { id: contactUser.id }
                }
            }
        });

        res.json({
            message: 'Contact added',
            contact: {
                id: contactUser.id,
                username: contactUser.username
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
