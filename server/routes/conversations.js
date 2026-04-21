const express = require('express');
const prisma = require('../db');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, async (req, res) => {
    try {
        const conversations = await prisma.conversation.findMany({
            where: {
                members: {
                    some: { id: req.user.id }
                }
            },
            include: {
                members: {
                    select: { id: true, username: true, name: true, avatar: true }
                },
                lastMessage: true
            },
            orderBy: { updatedAt: 'desc' }
        });

        // Translate 'id' to '_id' for frontend compatibility if needed
        const mappedConversations = conversations.map(c => {
            const copy = { ...c, _id: c.id };
            copy.members = copy.members.map(m => ({ ...m, _id: m.id }));
            if (copy.lastMessage) {
                copy.lastMessage = { ...copy.lastMessage, _id: copy.lastMessage.id };
            }
            return copy;
        });

        res.json(mappedConversations);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/', auth, async (req, res) => {
    try {
        const { receiverId } = req.body;

        if (!receiverId) return res.status(400).json({ error: 'Receiver ID is required' });

        const conversations = await prisma.conversation.findMany({
            where: {
                isGroup: false,
                members: {
                    some: { id: req.user.id }
                }
            },
            include: { 
                members: { select: { id: true, username: true, name: true, avatar: true } }
            }
        });
        
        let conversation = conversations.find(c => c.members.some(m => m.id === receiverId));

        if (conversation) {
            conversation._id = conversation.id;
            conversation.members = conversation.members.map(m => ({ ...m, _id: m.id }));
            return res.json(conversation);
        }

        conversation = await prisma.conversation.create({
            data: {
                isGroup: false,
                members: {
                    connect: [{ id: req.user.id }, { id: receiverId }]
                }
            },
            include: {
                members: {
                    select: { id: true, username: true, name: true, avatar: true }
                }
            }
        });

        conversation._id = conversation.id;
        conversation.members = conversation.members.map(m => ({ ...m, _id: m.id }));
        res.status(201).json(conversation);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
